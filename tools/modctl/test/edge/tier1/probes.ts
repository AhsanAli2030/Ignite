/**
 * Tier 1 probe catalog. Every probe mutates a known-CLEAN base (or a shipped
 * module) in ONE way, so a failure points at exactly one input shape.
 * `hyp` links to the hypothesis IDs in the campaign plan / report.
 */
import type { EntityDef, ModuleDef } from '../../../src/gen/def';
import { loadDef } from '../../../src/gen/def';
import { loadDefaults } from '../../../src/gen/defaults';
import { loadWorkflows, type WorkflowDoc } from '../../../src/gen/workflow';
import { listModuleNames, isDefModule } from '../../../src/manifests';
import { loadFixture } from '../lib/fixtures';

export interface Built {
  def: ModuleDef;
  doc?: WorkflowDoc | null;
  defaults?: Map<string, string>;
}
export interface Probe {
  id: string;
  cat: string;
  hyp: string[];
  note: string;
  build: () => Built | Promise<Built>;
}

const ALL = 'ADMIN|USER';
const fullApi = (del = 'ADMIN') => ({ list: ALL, detail: ALL, create: ALL, update: ALL, delete: del });
const clone = <T>(x: T): T => structuredClone(x);

export function baseDef(): ModuleDef {
  return {
    name: 'probe',
    entities: [
      {
        model: 'Widget',
        expose: 'crud',
        audit: true,
        fields: {
          name: 'string',
          sku: 'string!unique',
          qty: 'int=0',
          priceCents: 'money',
          active: 'boolean=true',
          kind: { values: ['SMALL', 'LARGE'] },
          notes: 'text?',
          madeOn: 'date?',
          category: { relation: 'Category', onDelete: 'Restrict' },
        },
        api: fullApi(),
        ui: {
          list: ['name', 'sku', 'qty', 'priceCents', 'active', 'kind', 'category'],
          form: ['name', 'sku', 'qty', 'priceCents', 'active', 'kind', 'notes', 'madeOn', 'category'],
        },
      },
      {
        model: 'Category',
        expose: 'crud',
        audit: true,
        fields: { name: 'string!unique', description: 'text?' },
        api: { list: ALL, detail: ALL, create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
        ui: { list: ['name', 'description'], form: ['name', 'description'] },
      },
    ],
    nav: {
      section: 'Probe',
      items: [
        { label: 'Widgets', to: 'widget', roles: ['ADMIN', 'USER'] },
        { label: 'Categories', to: 'category', roles: ['ADMIN', 'USER'] },
      ],
    },
    seed: true,
  };
}

export function baseDoc(): WorkflowDoc {
  return {
    workflows: [
      {
        name: 'widgetFlow',
        subject: 'Widget',
        initial: 'DRAFT',
        states: ['DRAFT', 'ACTIVE', 'RETIRED'],
        final: ['RETIRED'],
        transitions: [
          { action: 'activate', from: 'DRAFT', to: 'ACTIVE', roles: ALL },
          { action: 'retire', from: ['DRAFT', 'ACTIVE'], to: 'RETIRED', roles: 'ADMIN', pre: { requireNote: 'Say why' } },
        ],
      },
    ],
  } as WorkflowDoc;
}

const W = (d: ModuleDef) => d.entities.find((e) => e.model === 'Widget')!;
const C = (d: ModuleDef) => d.entities.find((e) => e.model === 'Category')!;
function addField(e: EntityDef, name: string, spec: EntityDef['fields'][string], where: { list?: boolean; form?: boolean } = {}) {
  e.fields[name] = spec;
  if (where.list !== false) e.ui!.list!.push(name);
  if (where.form !== false) e.ui!.form!.push(name);
}
function entity(model: string, fields: EntityDef['fields'], extra: Partial<EntityDef> = {}): EntityDef {
  const names = Object.keys(fields);
  return { model, expose: 'crud', audit: true, fields, api: fullApi(), ui: { list: [...names], form: [...names] }, ...extra };
}
/** Exact-string rename of a model across def + doc (model names are unique words). */
function renameModel(b: Built, from: string, to: string): Built {
  const swap = (x: unknown): unknown => {
    if (typeof x === 'string') return x === from ? to : x;
    if (Array.isArray(x)) return x.map(swap);
    if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k === from ? to : k, swap(v)]));
    return x;
  };
  return { ...b, def: swap(b.def) as ModuleDef, doc: b.doc ? (swap(b.doc) as WorkflowDoc) : b.doc };
}

// --- builders ---------------------------------------------------------------
type Mut = (d: ModuleDef) => void;
const P: Probe[] = [];
function d(id: string, cat: string, hyp: string[], note: string, mut: Mut) {
  P.push({ id, cat, hyp, note, build: () => { const def = baseDef(); mut(def); return { def }; } });
}
function dw(id: string, cat: string, hyp: string[], note: string, mut: (d: ModuleDef, doc: WorkflowDoc) => void) {
  P.push({ id, cat, hyp, note, build: () => { const def = baseDef(); const doc = baseDoc(); mut(def, doc); return { def, doc }; } });
}

// --- baseline ---------------------------------------------------------------
d('base', 'baseline', [], 'the unmodified probe base (must be CLEAN)', () => {});
dw('base-wf', 'baseline', [], 'base + a simple workflow (must be CLEAN)', () => {});

// --- relations (V1) -----------------------------------------------------------
d('rel-two-to-same-model', 'relations', ['V1'], 'Widget.category + Widget.altCategory → Category', (x) => addField(W(x), 'altCategory', { relation: 'Category', onDelete: 'SetNull' }));
d('rel-self-optional', 'relations', ['V1'], 'Category.parent → Category (SetNull)', (x) => addField(C(x), 'parent', { relation: 'Category', onDelete: 'SetNull' }));
d('rel-self-required', 'relations', ['V1'], 'Category.parent → Category (Restrict, required)', (x) => addField(C(x), 'parent', { relation: 'Category', onDelete: 'Restrict' }));
d('rel-mutual', 'relations', ['V1'], 'Widget→Category and Category.featured→Widget', (x) => addField(C(x), 'featured', { relation: 'Widget', onDelete: 'SetNull' }));
d('rel-two-external-user', 'relations', ['V1'], 'Widget.owner and Widget.reviewer → User', (x) => {
  addField(W(x), 'owner', { relation: 'User', external: { schema: 'api/prisma/schema/auth.prisma', labelFields: ['email'] }, onDelete: 'Cascade' });
  addField(W(x), 'reviewer', { relation: 'User', external: { schema: 'api/prisma/schema/auth.prisma', labelFields: ['email'] }, onDelete: 'SetNull' });
});
d('rel-external-user-one', 'relations', [], 'one external User relation (control)', (x) => addField(W(x), 'owner', { relation: 'User', external: { schema: 'api/prisma/schema/auth.prisma', labelFields: ['email'] }, onDelete: 'Cascade' }));
d('rel-setnull-required', 'relations', ['V1', 'V3'], 'onDelete SetNull with optional:false', (x) => { W(x).fields.category = { relation: 'Category', onDelete: 'SetNull', optional: false }; });
d('rel-noaction', 'relations', [], 'onDelete NoAction', (x) => { W(x).fields.category = { relation: 'Category', onDelete: 'NoAction' }; });
d('rel-cascade', 'relations', [], 'onDelete Cascade (control)', (x) => { W(x).fields.category = { relation: 'Category', onDelete: 'Cascade' }; });
d('rel-unique-one-to-one', 'relations', [], 'unique relation (1:1)', (x) => { W(x).fields.category = { relation: 'Category', onDelete: 'Cascade', unique: true }; });
d('rel-chain-three', 'relations', [], 'Widget→Category→Shelf, Shelf declared last', (x) => {
  addField(C(x), 'shelf', { relation: 'Shelf', onDelete: 'Restrict' });
  x.entities.push(entity('Shelf', { code: 'string!unique' }));
});
d('rel-label-id-only', 'relations', ['W10'], 'relation target with no string field (label falls back to id)', (x) => {
  const c = C(x);
  c.fields = { rank: 'int' };
  c.ui = { list: ['rank'], form: ['rank'] };
});
d('rel-label-first-last', 'relations', [], 'target labelled by firstName+lastName with optional lastName', (x) => {
  const c = C(x);
  c.fields = { firstName: 'string', lastName: 'string?' };
  c.ui = { list: ['firstName', 'lastName'], form: ['firstName', 'lastName'] };
});
d('rel-field-ending-id', 'relations', ['V4'], 'relation field named categoryId (FK becomes categoryIdId)', (x) => {
  const w = W(x);
  delete w.fields.category;
  w.ui!.list = w.ui!.list!.filter((f) => f !== 'category');
  w.ui!.form = w.ui!.form!.filter((f) => f !== 'category');
  addField(w, 'categoryId', { relation: 'Category', onDelete: 'Restrict' });
});
d('rel-external-options-path', 'relations', [], 'external User with optionsPath', (x) => addField(W(x), 'owner', { relation: 'User', external: { schema: 'api/prisma/schema/auth.prisma', labelFields: ['email'], optionsPath: '/users' }, onDelete: 'Cascade' }));
d('rel-external-missing-module', 'relations', [], 'external relation into a module that is not installed (attendance)', (x) => addField(W(x), 'employee', { relation: 'Employee', external: { schema: 'api/prisma/schema/attendance.prisma', labelFields: ['firstName', 'lastName'] }, onDelete: 'Cascade' }));
d('rel-target-expose-none', 'relations', [], 'picker target with expose:none', (x) => { const c = C(x); c.expose = 'none'; delete c.api; delete c.ui; x.nav!.items = x.nav!.items.filter((i) => i.to !== 'category'); });

// --- enums (V2) -----------------------------------------------------------------
d('enum-model-collision', 'enums', ['V2'], 'Widget.status enum + model WidgetStatus', (x) => { addField(W(x), 'status', { values: ['A', 'B'] }); x.entities.push(entity('WidgetStatus', { label: 'string' })); });
d('enum-cross-field-collision', 'enums', ['V2'], 'Widget.typeCode + WidgetType.code both → WidgetTypeCode', (x) => { addField(W(x), 'typeCode', { values: ['A', 'B'] }); x.entities.push(entity('WidgetType', { name: 'string', code: { values: ['X', 'Y'] } })); });
d('enum-duplicate-values', 'enums', ['V2'], "values ['A','A']", (x) => { W(x).fields.kind = { values: ['A', 'A'] }; });
d('enum-invalid-values', 'enums', ['V2'], "values ['a-b','1ST','HAS SPACE']", (x) => { W(x).fields.kind = { values: ['a-b', '1ST', 'HAS SPACE'] }; });
d('enum-keyword-values', 'enums', ['V2'], "values ['default','null','true','new']", (x) => { W(x).fields.kind = { values: ['default', 'null', 'true', 'new'] }; });
d('enum-default-not-in-values', 'enums', ['V2'], "default 'HUGE' not in values", (x) => { W(x).fields.kind = { values: ['SMALL', 'LARGE'], default: 'HUGE' }; });
d('enum-default-valid', 'enums', [], 'valid enum default (control)', (x) => { W(x).fields.kind = { values: ['SMALL', 'LARGE'], default: 'LARGE' }; });
d('enum-uppercase-field', 'enums', ['V2'], 'enum field named URL', (x) => addField(W(x), 'URL', { values: ['A', 'B'] }));
d('enum-optional-in-list', 'enums', ['V10'], 'optional enum shown in ui.list', (x) => { W(x).fields.kind = { values: ['SMALL', 'LARGE'], optional: true }; });
d('enum-optional-form-only', 'enums', [], 'optional enum in form only', (x) => { W(x).fields.kind = { values: ['SMALL', 'LARGE'], optional: true }; W(x).ui!.list = W(x).ui!.list!.filter((f) => f !== 'kind'); });
dw('enum-subject-state-collision', 'enums', ['V2', 'V5'], 'model WidgetState next to Widget workflow', (x) => { x.entities.push(entity('WidgetState', { label: 'string' })); });
d('enum-single-value', 'enums', [], "values ['ONLY']", (x) => { W(x).fields.kind = { values: ['ONLY'] }; });
d('enum-many-values', 'enums', [], '40 values', (x) => { W(x).fields.kind = { values: Array.from({ length: 40 }, (_, i) => `V${i}`) }; });

// --- defaults (V3) ----------------------------------------------------------------
d('def-text-unique', 'defaults', ['V3'], 'text!unique', (x) => { W(x).fields.notes = 'text!unique'; });
d('def-text-default', 'defaults', ['V3'], 'text=hello', (x) => { W(x).fields.notes = 'text=hello'; });
d('def-int-decimal', 'defaults', ['V3'], 'int=1.5', (x) => { W(x).fields.qty = 'int=1.5'; });
d('def-money-decimal', 'defaults', ['V3'], 'money=9.99', (x) => { W(x).fields.priceCents = 'money=9.99'; });
d('def-int-huge', 'defaults', ['V3'], 'int=99999999999 (beyond INT)', (x) => { W(x).fields.qty = 'int=99999999999'; });
d('def-int-negative', 'defaults', [], 'int=-5 (control)', (x) => { W(x).fields.qty = 'int=-5'; });
d('def-int-empty', 'defaults', ['V3'], "'int=' (empty default)", (x) => { W(x).fields.qty = 'int='; });
d('def-datetime-literal', 'defaults', ['V3'], 'datetime=2026-01-01', (x) => addField(W(x), 'madeAt', 'datetime=2026-01-01'));
d('def-date-literal', 'defaults', ['V3'], 'date=2026-01-01', (x) => { W(x).fields.madeOn = 'date=2026-01-01'; });
d('def-date-now', 'defaults', ['V3', 'A1'], 'date=now', (x) => { W(x).fields.madeOn = 'date=now'; });
d('def-datetime-now', 'defaults', ['A1'], 'datetime=now', (x) => addField(W(x), 'madeAt', 'datetime=now'));
d('def-object-boolean-false', 'defaults', ['V3'], "{type:'boolean', default:'false'}", (x) => { W(x).fields.active = { type: 'boolean', default: 'false' }; });
d('def-object-int-abc', 'defaults', ['V3'], "{type:'int', default:'abc'}", (x) => { W(x).fields.qty = { type: 'int', default: 'abc' }; });
d('def-object-image-default', 'defaults', ['V3'], "{type:'image', default:'x'} (shorthand forbids image defaults)", (x) => addField(W(x), 'photo', { type: 'image', default: 'x' }));
d('def-string-quotes', 'defaults', [], 'string default with quotes/backtick/${}', (x) => { W(x).fields.name = 'string=a"b\'c`d${x}\\e'; });
d('def-string-unicode', 'defaults', [], 'string=کتاب', (x) => { W(x).fields.name = 'string=کتاب'; });
d('def-loose-bang', 'defaults', ['V3'], "'string!' passes validateDef, not the parser", (x) => { W(x).fields.name = 'string!'; });
d('def-int-abc', 'defaults', ['V3'], 'int=abc', (x) => { W(x).fields.qty = 'int=abc'; });
d('def-boolean-yes', 'defaults', ['V3'], 'boolean=yes', (x) => { W(x).fields.active = 'boolean=yes'; });
d('def-time-default', 'defaults', ['V3'], 'time=09:00', (x) => addField(W(x), 'opensAt', 'time=09:00'));
d('def-unique-optional', 'defaults', [], 'string!unique?', (x) => { W(x).fields.sku = 'string!unique?'; });
d('def-boolean-false', 'defaults', [], 'boolean=false (control)', (x) => { W(x).fields.active = 'boolean=false'; });

// --- field names (V4) -------------------------------------------------------------
const facet = (name: string, spec: EntityDef['fields'][string] = 'boolean') => (x: ModuleDef) => addField(W(x), name, spec);
d('fld-id', 'field-names', ['V4'], "field named 'id'", (x) => addField(W(x), 'id', 'string'));
d('fld-createdAt', 'field-names', ['V4'], "field named 'createdAt'", (x) => addField(W(x), 'createdAt', 'datetime'));
d('fld-updatedAt', 'field-names', ['V4'], "field named 'updatedAt'", (x) => addField(W(x), 'updatedAt', 'datetime'));
d('fld-createdById', 'field-names', ['V4'], "field named 'createdById' on an audited entity", (x) => addField(W(x), 'createdById', 'string?'));
d('fld-rel-fk-collision', 'field-names', ['V4'], "string field 'categoryId' next to relation 'category'", (x) => addField(W(x), 'categoryId', 'string'));
d('fld-facet-page', 'field-names', ['V4'], "boolean 'page' in ui.list", facet('page'));
d('fld-facet-limit', 'field-names', ['V4'], "boolean 'limit' in ui.list", facet('limit'));
d('fld-facet-sort', 'field-names', ['V4'], "boolean 'sort' in ui.list", facet('sort'));
d('fld-facet-q', 'field-names', ['V4'], "enum 'q' in ui.list", facet('q', { values: ['A', 'B'] }));
d('fld-facet-from', 'field-names', ['V4'], "boolean 'from' in ui.list", facet('from'));
d('fld-facet-own', 'field-names', ['V4'], "boolean 'own' in ui.list", facet('own'));
d('fld-state-non-subject', 'field-names', ['V4'], "enum 'state' on a non-workflow entity", facet('state', { values: ['ON', 'OFF'] }));
d('fld-facet-delete', 'field-names', ['V4'], "boolean 'delete' in ui.list", facet('delete'));
d('fld-facet-public', 'field-names', ['V4'], "boolean 'public' in ui.list", facet('public'));
d('fld-snake-camel-pair', 'field-names', ['V4'], "enums 'fooBar' and 'foo_bar'", (x) => { addField(W(x), 'fooBar', { values: ['A'] }); addField(W(x), 'foo_bar', { values: ['B'] }); });
d('fld-constructor', 'field-names', [], "string field 'constructor'", (x) => addField(W(x), 'constructor', 'string?'));
d('fld-js-keywords', 'field-names', [], "string fields default/class/new/function", (x) => { for (const k of ['default', 'class', 'new', 'function']) addField(W(x), k, 'string?'); });
d('fld-hyphen', 'field-names', ['V4'], "field 'first-name'", (x) => addField(W(x), 'first-name', 'string'));
d('fld-digit-start', 'field-names', ['V4'], "field '2fa'", (x) => addField(W(x), '2fa', 'boolean'));
d('fld-uppercase-string', 'field-names', [], "string field 'Name'", (x) => addField(W(x), 'Name', 'string?'));
d('fld-long-name', 'field-names', ['V5'], '70-character field name', (x) => addField(W(x), 'a'.repeat(70), 'string?'));
d('fld-90-fields', 'scale', [], '90 string fields on one entity', (x) => { for (let i = 0; i < 90; i++) addField(W(x), `field${i}`, 'string?', { list: i < 10 }); });

// --- model names (V5) ---------------------------------------------------------------
const model = (name: string) => (x: ModuleDef) => { x.entities.push(entity(name, { title: 'string' })); };
for (const m of ['User', 'Role', 'RefreshToken', 'Prisma', 'Form', 'Option', 'Summary', 'List', 'Create', 'Transition', 'Order', 'Group', 'Class', 'Event']) {
  d(`mdl-${m}`, 'model-names', ['V5'], `model named ${m}`, model(m));
}
d('mdl-model-create-suffix', 'model-names', ['V5'], 'model WidgetCreate next to Widget', model('WidgetCreate'));
d('mdl-case-pair', 'model-names', ['V5'], 'models APIKey and Apikey', (x) => { model('APIKey')(x); model('Apikey')(x); });
d('mdl-acronym', 'model-names', [], 'model APIKey (control for case pair)', model('APIKey'));
d('mdl-long', 'model-names', ['V5'], '60-character model name with a relation', (x) => { x.entities.push(entity('L' + 'o'.repeat(59), { title: 'string', category: { relation: 'Category', onDelete: 'Restrict' } })); });
d('mdl-lowercase', 'model-names', ['V5'], "lowercase model 'gadget'", model('gadget'));
d('mdl-dom-globals', 'model-names', [], 'models File, Image, Date, Map, Record, Error', (x) => { for (const m of ['File', 'Image', 'Date', 'Map', 'Record', 'Error']) model(m)(x); });
d('mdl-plural-irregular', 'model-names', [], 'models Person, Child, Series',(x) => { for (const m of ['Person', 'Child', 'Series']) model(m)(x); });
for (const subject of ['Note', 'Action', 'Actor']) {
  P.push({
    id: `mdl-subject-${subject.toLowerCase()}`, cat: 'model-names', hyp: ['V5'], note: `workflow subject named ${subject}`,
    build: () => {
      const b = renameModel({ def: baseDef(), doc: baseDoc() }, 'Widget', subject);
      b.def.nav!.items[0].to = subject.toLowerCase();
      return b;
    },
  });
}

// --- module names (V6) --------------------------------------------------------------
const MODULE_NAMES: [string, string][] = [
  ['hyphen', 'my-mod'], ['digit-start', '2mod'], ['space', 'my mod'], ['uppercase', 'MyMod'], ['auth', 'auth'], ['schema', 'schema'],
  ['prisma', 'prisma'], ['uploads', 'uploads'], ['users', 'users'], ['common', 'common'], ['admin', 'admin'], ['class', 'class'],
  ['shop', 'shop'], ['health', 'health'],
];
for (const [slug, n] of MODULE_NAMES) d(`mod-${slug}`, 'module-names', ['V6'], `module named '${n}'`, (x) => { x.name = n; });

// --- workflows (V7) -----------------------------------------------------------------
dw('wf-name-equals-model', 'workflows', ['V7'], "workflow named 'widget' on Widget", (_x, doc) => { doc.workflows![0].name = 'widget'; });
dw('wf-name-equals-action', 'workflows', ['V7'], "workflow named 'activate' with an 'activate' action", (_x, doc) => { doc.workflows![0].name = 'activate'; });
for (const n of ['delete', 'class', 'new', 'default']) dw(`wf-name-${n}`, 'workflows', ['V7'], `workflow named '${n}'`, (_x, doc) => { doc.workflows![0].name = n; });
for (const a of ['history', 'legal', 'counts', 'constructor', 'apply', 'delete', 'return']) {
  dw(`wf-action-${a}`, 'workflows', ['V7'], `action named '${a}'`, (_x, doc) => { doc.workflows![0].transitions[0].action = a; });
}
dw('wf-unknown-role', 'workflows', ['V8'], "transition role 'MANAGER' not declared", (_x, doc) => { doc.workflows![0].transitions[0].roles = 'ADMIN|MANAGER'; });
dw('wf-role-quote', 'workflows', ['V8', 'V9'], "transition role O'NEIL", (_x, doc) => { doc.workflows![0].transitions[0].roles = "ADMIN|O'NEIL"; });
dw('wf-declared-role', 'workflows', [], 'declared custom role MANAGER (control)', (_x, doc) => { doc.roles = ['MANAGER']; doc.workflows![0].transitions[0].roles = 'ADMIN|MANAGER'; });
dw('wf-12-states-self-loop', 'workflows', [], '12 states incl. a self-loop', (_x, doc) => {
  const states = Array.from({ length: 12 }, (_, i) => `S${i}`);
  doc.workflows![0] = {
    name: 'widgetFlow', subject: 'Widget', initial: 'S0', states, final: ['S11'],
    transitions: [
      ...states.slice(0, -1).map((s, i) => ({ action: `go${i}`, from: s, to: states[i + 1], roles: ALL })),
      { action: 'touch', from: 'S3', to: 'S3', roles: ALL },
    ],
  };
});
dw('wf-subject-readonly', 'workflows', ['V8'], 'workflow on an expose:readonly subject', (x) => { W(x).expose = 'readonly'; W(x).api = { list: ALL, detail: ALL }; });
dw('wf-stamp-date', 'workflows', [], 'post.stamp on a date (not datetime) field', (_x, doc) => { doc.workflows![0].transitions[0].post = { stamp: ['madeOn'] }; });
dw('wf-require-fields-every-type', 'workflows', ['W4'], 'requireFields covering string/int/money/boolean/date/datetime/time/enum/relation/image/file', (x, doc) => {
  const w = W(x);
  for (const [n, s] of [['startsAt', 'datetime?'], ['opensAt', 'time?'], ['photo', 'image?'], ['manual', 'file?']] as const) addField(w, n, s, { list: false });
  doc.workflows![0].transitions[0].pre = { requireFields: ['name', 'qty', 'priceCents', 'active', 'madeOn', 'startsAt', 'opensAt', 'kind', 'category', 'photo', 'manual'] };
});
dw('wf-require-fields-optional-time', 'workflows', ['W4'], 'requireFields on an optional time', (x, doc) => { addField(W(x), 'opensAt', 'time?', { list: false }); doc.workflows![0].transitions[0].pre = { requireFields: ['opensAt'] }; });
dw('wf-range-money', 'workflows', [], 'pre.range on money and int (control)', (_x, doc) => { doc.workflows![0].transitions[0].pre = { range: [{ field: 'priceCents', min: 1 }, { field: 'qty', min: 0, max: 10 }] }; });
dw('wf-related-state', 'workflows', [], 'relatedState on a relation whose target has a workflow', (_x, doc) => {
  doc.workflows!.push({ name: 'categoryFlow', subject: 'Category', initial: 'OPEN', states: ['OPEN', 'CLOSED'], final: ['CLOSED'], transitions: [{ action: 'close', from: 'OPEN', to: 'CLOSED', roles: 'ADMIN' }] });
  doc.workflows![0].transitions[0].pre = { relatedState: [{ relation: 'category', in: ['OPEN'] }] };
});
dw('wf-cascade-via-mismatch', 'workflows', ['V7', 'A10'], 'cascade from Category to Widget whose back-relation is parentCategory', (x, doc) => {
  const w = W(x);
  delete w.fields.category;
  w.ui!.list = w.ui!.list!.filter((f) => f !== 'category');
  w.ui!.form = w.ui!.form!.filter((f) => f !== 'category');
  addField(w, 'parentCategory', { relation: 'Category', onDelete: 'Restrict' });
  doc.workflows!.push({
    name: 'categoryFlow', subject: 'Category', initial: 'OPEN', states: ['OPEN', 'CLOSED'], final: ['CLOSED'],
    transitions: [{ action: 'close', from: 'OPEN', to: 'CLOSED', roles: 'ADMIN', post: { cascade: [{ entity: 'Widget', from: ['DRAFT', 'ACTIVE'], to: 'RETIRED', action: 'retire', note: 'Category closed' }] } }],
  });
});
dw('wf-cascade-note-backtick', 'workflows', ['V9'], 'cascade note containing a backtick and ${}', (_x, doc) => {
  doc.workflows!.push({
    name: 'categoryFlow', subject: 'Category', initial: 'OPEN', states: ['OPEN', 'CLOSED'], final: ['CLOSED'],
    transitions: [{ action: 'close', from: 'OPEN', to: 'CLOSED', roles: 'ADMIN', post: { cascade: [{ entity: 'Widget', from: ['DRAFT', 'ACTIVE'], to: 'RETIRED', action: 'retire', note: 'closed `now` ${1+1}' }] } }],
  });
});
dw('wf-cascade-control', 'workflows', [], 'cascade from Category to Widget (control)', (_x, doc) => {
  doc.workflows!.push({
    name: 'categoryFlow', subject: 'Category', initial: 'OPEN', states: ['OPEN', 'CLOSED'], final: ['CLOSED'],
    transitions: [{ action: 'close', from: 'OPEN', to: 'CLOSED', roles: 'ADMIN', post: { cascade: [{ entity: 'Widget', from: ['DRAFT', 'ACTIVE'], to: 'RETIRED', action: 'retire', note: 'Category closed' }] } }],
  });
});
dw('wf-require-note-quotes', 'workflows', ['V9'], 'requireNote message with quotes, backtick and ${}', (_x, doc) => { doc.workflows![0].transitions[1].pre = { requireNote: 'Say "why" `now` ${x} it\'s' }; });
dw('wf-english-guard-effect', 'workflows', ['W13'], 'English guard + effect (scaffolded throwing seams)', (_x, doc) => { doc.workflows![0].transitions[0].guard = 'Reject unless qty > 0.'; doc.workflows![0].transitions[0].effect = 'Log the activation.'; });
dw('wf-state-labels', 'workflows', ['W7'], 'labels tone/text on the workflow state', (_x, doc) => { doc.labels = { Widget: { state: { tone: { RETIRED: 'destructive', '*': 'secondary' }, text: { DRAFT: 'Draft (new)' } } } } as WorkflowDoc['labels']; });

// --- access strings (V8) ---------------------------------------------------------------
d('acc-empty-delete', 'access', ['V8'], "api.delete = ''", (x) => { W(x).api!.delete = ''; });
d('acc-trailing-pipe', 'access', ['V8'], "api.delete = 'ADMIN|'", (x) => { W(x).api!.delete = 'ADMIN|'; });
d('acc-lowercase-role', 'access', ['V8'], "api.list = 'admin'", (x) => { W(x).api!.list = 'admin|USER'; });
d('acc-unknown-def-role', 'access', ['V8'], "api.update = 'STAFF' (never declared)", (x) => { W(x).api!.update = 'ADMIN|STAFF'; });
d('acc-readonly-with-writes', 'access', ['V8'], 'expose:readonly but create/update/delete granted', (x) => { W(x).expose = 'readonly'; });
d('acc-public-create-audited', 'access', ['A8'], "audited entity with create:'public'", (x) => { W(x).api!.create = 'public'; });
d('acc-public-list', 'access', ['A7'], "list/detail 'public' with ui.public whitelist", (x) => { W(x).api!.list = 'public'; W(x).api!.detail = 'public'; W(x).ui!.public = ['name', 'priceCents']; });
d('acc-public-list-nested-relation', 'access', ['A7'], 'ui.public includes a relation', (x) => { W(x).api!.list = 'public'; W(x).api!.detail = 'public'; W(x).ui!.public = ['name', 'category']; });
d('acc-admin-or-public', 'access', ['V8'], "api.list = 'ADMIN|public'", (x) => { W(x).api!.list = 'ADMIN|public'; });

// --- injection (V9) -----------------------------------------------------------------
const view = (blocks: unknown[], extra: Record<string, unknown> = {}) => ({ route: 'desk', nav: { label: 'Desk' }, variants: [{ roles: ALL, blocks }], ...extra });
dw('inj-view-title-quote', 'injection', ['V9'], 'view block title with a double quote', (_x, doc) => { doc.views = [view([{ type: 'table', entity: 'Widget', title: 'Say "hi"' }])] as WorkflowDoc['views']; });
dw('inj-view-nav-label-quote', 'injection', ['V9'], 'view nav label with a double quote', (_x, doc) => { doc.views = [view([{ type: 'table', entity: 'Widget' }], { nav: { label: 'Desk "A"' } })] as WorkflowDoc['views']; });
d('inj-nav-label-quote', 'injection', ['V9'], 'def nav item label with quotes', (x) => { x.nav!.items[0].label = 'Widgets "beta" it\'s'; });
d('inj-nav-section-quote', 'injection', ['V9'], 'def nav section with quotes', (x) => { x.nav!.section = 'Probe\'s "zone"'; });
d('inj-nav-to-quote', 'injection', ['V9'], "nav item to: wid'get", (x) => { x.nav!.items[0].to = "wid'get"; });
d('inj-nav-html', 'injection', [], 'nav label with HTML (React should escape)', (x) => { x.nav!.items[0].label = '<img src=x onerror=alert(1)>'; });
dw('inj-band-backtick', 'injection', ['V9'], 'label band text with a backtick', (_x, doc) => { doc.labels = { Widget: { qty: { bands: [{ lt: 1, text: 'none `left`', tone: 'destructive' }, { text: '{value}', tone: 'default' }] } } } as WorkflowDoc['labels']; });
dw('inj-band-dollar', 'injection', ['V9'], 'label band text with ${...}', (_x, doc) => { doc.labels = { Widget: { qty: { bands: [{ lt: 1, text: '${process.pid}', tone: 'destructive' }, { text: '{value}', tone: 'default' }] } } } as WorkflowDoc['labels']; });
dw('inj-enum-text-quote', 'injection', ['V9'], 'enum text label with quotes', (_x, doc) => { doc.labels = { Widget: { kind: { text: { SMALL: 'It\'s "small" `x`' } } } } as WorkflowDoc['labels']; });
dw('inj-unicode', 'injection', [], 'Urdu/emoji in nav, view titles and labels (control)', (x, doc) => { x.nav!.section = 'کتب خانہ 📚'; doc.views = [view([{ type: 'table', entity: 'Widget', title: 'آج کی فہرست ✅' }])] as WorkflowDoc['views']; doc.labels = { Widget: { kind: { text: { SMALL: 'چھوٹا' } } } } as WorkflowDoc['labels']; });

// --- ui / views (V10, W8, W9) --------------------------------------------------------------
d('ui-search-int', 'ui-views', ['V10'], "ui.search ['qty']", (x) => { W(x).ui!.search = ['qty']; });
d('ui-search-enum', 'ui-views', ['V10'], "ui.search ['kind']", (x) => { W(x).ui!.search = ['kind']; });
d('ui-search-date', 'ui-views', ['V10'], "ui.search ['madeOn']", (x) => { W(x).ui!.search = ['madeOn']; });
d('ui-search-boolean', 'ui-views', ['V10'], "ui.search ['active']", (x) => { W(x).ui!.search = ['active']; });
d('ui-search-relation', 'ui-views', [], "ui.search ['category'] (control)", (x) => { W(x).ui!.search = ['category']; });
dw('ui-cards-title-date', 'ui-views', ['V10'], 'cards titleField of type date', (_x, doc) => { doc.views = [view([{ type: 'cards', entity: 'Widget', titleField: 'madeOn' }])] as WorkflowDoc['views']; });
dw('ui-cards-title-boolean', 'ui-views', ['V10'], 'cards titleField of type boolean', (_x, doc) => { doc.views = [view([{ type: 'cards', entity: 'Widget', titleField: 'active' }])] as WorkflowDoc['views']; });
dw('ui-queue-title-money', 'ui-views', ['V10'], 'queue titleField of type money', (_x, doc) => { doc.views = [view([{ type: 'queue', entity: 'Widget', titleField: 'priceCents' }])] as WorkflowDoc['views']; });
dw('ui-cards-title-enum', 'ui-views', [], 'cards titleField of type enum', (_x, doc) => { doc.views = [view([{ type: 'cards', entity: 'Widget', titleField: 'kind' }])] as WorkflowDoc['views']; });
d('ui-required-missing-from-form', 'ui-views', ['V10'], "required 'name' left out of ui.form", (x) => { W(x).ui!.form = W(x).ui!.form!.filter((f) => f !== 'name'); });
dw('ui-scope-own-on-public-list', 'ui-views', ['V10'], "scope:'own' block on a public list", (x, doc) => { W(x).api!.list = 'public'; W(x).ui!.public = ['name']; doc.views = [view([{ type: 'table', entity: 'Widget', scope: 'own' }])] as WorkflowDoc['views']; });
for (const comp of ['Page', 'PageHeader', 'DataTable', 'KpiTile']) {
  dw(`ui-custom-${comp}`, 'ui-views', ['V10'], `custom block component named ${comp}`, (_x, doc) => { doc.views = [view([{ type: 'custom', component: comp }])] as WorkflowDoc['views']; });
}
dw('ui-all-blocks', 'ui-views', [], 'every block type, chart kind and metric form (control)', (x, doc) => {
  addField(W(x), 'discountCents', 'money?', { list: false });
  doc.views = [view([
    { type: 'stats', workflow: 'widgetFlow', span: 6 },
    { type: 'diagram', workflow: 'widgetFlow', span: 6 },
    { type: 'kpi', entity: 'Widget', metric: 'total', title: 'All', span: 3 },
    { type: 'kpi', entity: 'Widget', metric: 'by.state.ACTIVE', title: 'Active', span: 3 },
    { type: 'kpi', entity: 'Widget', metric: 'sum.priceCents', title: 'Value', span: 3, period: '7d' },
    { type: 'kpi', entity: 'Widget', metric: 'avg.discountCents', title: 'Avg discount', span: 3, period: 'today' },
    ...['donut', 'bar', 'column', 'gauge', 'progress', 'split'].map((kind) => ({ type: 'chart', entity: 'Widget', kind, metric: 'by.kind', title: kind, span: 4, period: '30d' })),
    { type: 'table', entity: 'Widget', filter: { state: ['ACTIVE'] }, span: 6 },
    { type: 'cards', entity: 'Widget', titleField: 'name', fields: ['sku', 'priceCents', 'category'], span: 6 },
    { type: 'queue', entity: 'Widget', titleField: 'name', fields: ['category'], actions: true, filter: { state: ['DRAFT'] } },
    { type: 'table', entity: 'Widget', scope: 'own', title: 'Mine' },
    { type: 'custom', component: 'WidgetHeatmap' },
  ])] as WorkflowDoc['views'];
});
dw('ui-kpi-role-without-list', 'ui-views', ['W8'], 'kpi for a role that cannot list the entity', (x, doc) => { W(x).api!.list = 'ADMIN'; doc.views = [view([{ type: 'kpi', entity: 'Widget', metric: 'total' }])] as WorkflowDoc['views']; });
dw('ui-variant-extra-field', 'ui-views', ['A3'], 'ui variant list with a column not in the base list', (_x, doc) => { doc.ui = [{ entity: 'Widget', roles: 'USER', list: ['name', 'notes', 'madeOn'] }] as WorkflowDoc['ui']; });
d('ui-no-nav', 'ui-views', ['W8'], 'def without nav', (x) => { delete x.nav; });
d('ui-nav-duplicate', 'ui-views', ['W8'], 'nav lists the same route twice', (x) => { x.nav!.items.push({ label: 'Widgets again', to: 'widget', roles: ['ADMIN'] }); });
d('ui-nav-dangling', 'ui-views', ['W8'], 'nav item pointing at a route that does not exist', (x) => { x.nav!.items.push({ label: 'Ghost', to: 'ghost', roles: ['ADMIN'] }); });
d('ui-nav-empty-roles', 'ui-views', ['W8'], 'nav item with roles []', (x) => { x.nav!.items[0].roles = []; });
d('ui-empty-list', 'ui-views', [], 'ui.list = []', (x) => { W(x).ui!.list = []; });
d('ui-no-ui', 'ui-views', [], 'entity with no ui block', (x) => { delete W(x).ui; });
d('ui-dateField-object-form', 'ui-views', [], 'ui.dateField naming an object-form datetime field', (x) => { addField(W(x), 'startsAt', { type: 'datetime' }); W(x).ui!.dateField = 'startsAt'; });

// --- children / computed (V11, A10) -----------------------------------------------------------
function order(x: ModuleDef, grandchild?: 'before' | 'after') {
  x.entities.push(entity('PurchaseOrder', { reference: 'string!unique', totalCents: 'money=0' }, { children: [{ entity: 'PurchaseLine', rowTotal: ['quantity', 'unitPriceCents'] }] }));
  // Nested-only children: reads only, parent relation kept in the form (as amazonstore's OrderItem).
  const line = entity('PurchaseLine', { purchaseOrder: { relation: 'PurchaseOrder', onDelete: 'Cascade' }, sku: 'string', quantity: 'int=1', unitPriceCents: 'money' }, {
    api: { list: 'ADMIN', detail: 'ADMIN' },
    ui: { list: ['sku', 'quantity', 'unitPriceCents'], form: ['purchaseOrder', 'sku', 'quantity', 'unitPriceCents'] },
  });
  if (grandchild) {
    line.children = ['LineNote'];
    const note = entity('LineNote', { purchaseLine: { relation: 'PurchaseLine', onDelete: 'Cascade' }, body: 'text' }, {
      api: { list: 'ADMIN', detail: 'ADMIN' },
      ui: { list: ['body'], form: ['purchaseLine', 'body'] },
    });
    if (grandchild === 'before') x.entities.push(note, line);
    else x.entities.push(line, note);
  } else x.entities.push(line);
  x.nav!.items.push({ label: 'Orders', to: 'purchase-order', roles: ['ADMIN', 'USER'] });
}
d('ch-basic', 'children', [], 'parent with nested lines and rowTotal (control)', (x) => order(x));
d('ch-grandchild-declared-after', 'children', ['V11', 'A10'], 'grandchild declared after its parent child', (x) => order(x, 'after'));
d('ch-grandchild-declared-before', 'children', ['V11'], 'grandchild declared before its parent child', (x) => order(x, 'before'));
d('ch-as-collides-with-field', 'children', ['V11'], "children as: 'reference' (an existing field)", (x) => { order(x); (x.entities.find((e) => e.model === 'PurchaseOrder')!.children![0] as { as?: string }).as = 'reference'; });
d('ch-as-hyphen', 'children', ['V9'], "children as: 'purchase-lines'", (x) => { order(x); (x.entities.find((e) => e.model === 'PurchaseOrder')!.children![0] as { as?: string }).as = 'purchase-lines'; });
d('ch-computed-money', 'children', ['W13'], "computed: ['totalCents'] with no seam implementation", (x) => { order(x); const po = x.entities.find((e) => e.model === 'PurchaseOrder')!; po.computed = ['totalCents']; po.ui!.form = po.ui!.form!.filter((f) => f !== 'totalCents'); });
d('rel-owner-unaudited', 'relations', ['V4'], "external User relation named 'owner' on a NON-audited entity", (x) => { W(x).audit = false; addField(W(x), 'owner', { relation: 'User', external: { schema: 'api/prisma/schema/auth.prisma', labelFields: ['email'] }, onDelete: 'Cascade' }); });
d('rel-external-user-manager', 'relations', [], "one external User relation named 'manager' (control)", (x) => addField(W(x), 'manager', { relation: 'User', external: { schema: 'api/prisma/schema/auth.prisma', labelFields: ['email'] }, onDelete: 'SetNull' }));
d('ch-computed-relation', 'children', ['V11'], "computed: ['category'] (a relation)", (x) => { W(x).computed = ['category']; W(x).ui!.form = W(x).ui!.form!.filter((f) => f !== 'category'); });
dw('ch-child-is-workflow-subject', 'children', ['A10'], 'nested child that drives its own workflow', (x, doc) => {
  order(x);
  doc.workflows!.push({ name: 'lineFlow', subject: 'PurchaseLine', initial: 'OPEN', states: ['OPEN', 'PICKED'], final: ['PICKED'], transitions: [{ action: 'pick', from: 'OPEN', to: 'PICKED', roles: 'ADMIN' }] });
});

// --- files (V11) ------------------------------------------------------------------------
d('file-basic', 'files', [], 'image + file, required and optional (control)', (x) => { addField(W(x), 'photo', 'image'); addField(W(x), 'thumb', 'image?'); addField(W(x), 'manual', 'file?'); });
d('file-image-unique', 'files', ['V11'], 'image!unique', (x) => addField(W(x), 'photo', 'image!unique'));
d('file-object-image', 'files', ['V11'], "{type:'image'} object form", (x) => addField(W(x), 'photo', { type: 'image' }));
d('file-object-file-optional', 'files', ['V11'], "{type:'file', optional:true}", (x) => addField(W(x), 'manual', { type: 'file', optional: true }));
d('file-public', 'files', ['A7'], 'image in a public whitelist', (x) => { addField(W(x), 'photo', 'image?'); W(x).api!.list = 'public'; W(x).api!.detail = 'public'; W(x).ui!.public = ['name', 'photo']; });

// --- scale --------------------------------------------------------------------------------
d('scale-long-fk-names', 'scale', ['V5'], '55-char model with a 50-char relation field (64-char MySQL identifiers)', (x) => {
  x.entities.push(entity('M' + 'x'.repeat(54), { title: 'string', ['r' + 'y'.repeat(49)]: { relation: 'Category', onDelete: 'Restrict' } }));
});
d('scale-30-entities', 'scale', [], '30 entities in one module', (x) => { for (let i = 0; i < 30; i++) x.entities.push(entity(`Thing${i}`, { title: 'string', category: { relation: 'Category', onDelete: 'Restrict' } })); });

// --- type × modifier matrix ---------------------------------------------------------------
const MATRIX: Record<string, Record<string, EntityDef['fields'][string]>> = {
  string: { sReq: 'string', sOpt: 'string?', sUniq: 'string!unique', sDef: 'string=hello' },
  text: { tReq: 'text', tOpt: 'text?' },
  int: { iReq: 'int', iOpt: 'int?', iUniq: 'int!unique', iDef: 'int=3' },
  money: { mReq: 'money', mOpt: 'money?', mUniq: 'money!unique', mDef: 'money=100' },
  boolean: { bReq: 'boolean', bOpt: 'boolean?', bDef: 'boolean=false' },
  date: { dReq: 'date', dOpt: 'date?', dUniq: 'date!unique' },
  datetime: { dtReq: 'datetime', dtOpt: 'datetime?', dtDef: 'datetime=now' },
  time: { tmReq: 'time', tmOpt: 'time?', tmUniq: 'time!unique' },
  enum: { eReq: { values: ['A', 'B'] }, eOpt: { values: ['A', 'B'], optional: true }, eDef: { values: ['A', 'B'], default: 'B' } },
  // Two different targets: two relations to ONE model is V1, probed separately.
  relation: { rReq: { relation: 'Category', onDelete: 'Restrict' }, rOpt: { relation: 'Widget', onDelete: 'SetNull' } },
  image: { imReq: 'image', imOpt: 'image?' },
  file: { fReq: 'file', fOpt: 'file?' },
};
for (const [type, fields] of Object.entries(MATRIX)) {
  d(`type-${type}`, 'type-matrix', [], `${type}: ${Object.values(fields).map((f) => (typeof f === 'string' ? f : JSON.stringify(f))).join(', ')}`, (x) => {
    x.entities.unshift(entity('Sample', { label: 'string', ...fields }));
    x.nav!.items.push({ label: 'Samples', to: 'sample', roles: ['ADMIN', 'USER'] });
  });
}

// --- storefront (V11, W12) — mutations of the shipped amazonstore --------------------------
async function amazon(): Promise<Built> {
  return { def: clone(await loadDef('amazonstore')), doc: clone(loadWorkflows('amazonstore')), defaults: loadDefaults('amazonstore') };
}
/** Apply the same rename to the hand-written defaults, so only GENERATED code can still mention the old name. */
function renameInDefaults(b: Built, pairs: [RegExp, string][]): Built {
  const out = new Map<string, string>();
  for (const [p, src] of b.defaults ?? new Map()) out.set(p, pairs.reduce((s, [re, to]) => s.replace(re, to), src));
  return { ...b, defaults: out };
}
P.push({ id: 'shop-control', cat: 'storefront', hyp: [], note: 'amazonstore unmodified (control)', build: amazon });
P.push({ id: 'shop-without-defaults', cat: 'storefront', hyp: ['V11'], note: 'amazonstore with no hand-written seams (what a new storefront def gets)', build: async () => ({ ...(await amazon()), defaults: new Map() }) });
P.push({
  id: 'shop-customer-renamed', cat: 'storefront', hyp: ['V11'], note: 'Customer model renamed Shopper (seams renamed too)',
  build: async () => renameInDefaults(renameModel(await amazon(), 'Customer', 'Shopper'), [[/\bCustomer/g, 'Shopper'], [/\bcustomer/g, 'shopper']]),
});
P.push({
  id: 'shop-no-order-number', cat: 'storefront', hyp: ['V11', 'W12'], note: 'Order.orderNumber renamed reference',
  build: async () => {
    const b = await amazon();
    const o = b.def.entities.find((e) => e.model === 'Order')!;
    o.fields.reference = o.fields.orderNumber;
    delete o.fields.orderNumber;
    for (const k of ['list', 'form', 'search', 'public'] as const) if (o.ui?.[k]) o.ui[k] = o.ui[k]!.map((f) => (f === 'orderNumber' ? 'reference' : f));
    b.doc = JSON.parse(JSON.stringify(b.doc).replaceAll('"orderNumber"', '"reference"'));
    return renameInDefaults(b, [[/\borderNumber\b/g, 'reference']]);
  },
});
P.push({
  id: 'shop-handle-not-slug', cat: 'storefront', hyp: ['W12'], note: 'Product.slug renamed handle',
  build: async () => {
    const b = await amazon();
    const p = b.def.entities.find((e) => e.model === 'Product')!;
    p.fields.handle = p.fields.slug;
    delete p.fields.slug;
    for (const k of ['list', 'form', 'search', 'public'] as const) if (p.ui?.[k]) p.ui[k] = p.ui[k]!.map((f) => (f === 'slug' ? 'handle' : f));
    b.doc!.storefront!.product.slug = 'handle';
    // Seams never mention slug; the seed does (for every catalog entity) — drop it.
    b.defaults = new Map([...(b.defaults ?? new Map())].filter(([p]) => !p.includes('seed-')));
    return b;
  },
});

// --- Tier 2 fixtures (must be CLEAN before their full-depth runs) --------------------------
for (const name of ['edgea', 'edgeb', 'edgec']) {
  P.push({ id: `fixture-${name}`, cat: 'fixture', hyp: [], note: `Tier 2 fixture ${name}`, build: async () => { const f = await loadFixture(name); return { def: f.def, doc: f.doc, defaults: f.defaults }; } });
}

// --- catalog (every shipped def module, must be CLEAN) ------------------------------------
for (const name of listModuleNames().filter((n) => isDefModule(n))) {
  P.push({ id: `catalog-${name}`, cat: 'catalog', hyp: [], note: `shipped module ${name}`, build: async () => ({ def: await loadDef(name), doc: loadWorkflows(name), defaults: loadDefaults(name) }) });
}

export const PROBES: Probe[] = P;
