/**
 * Load an app spec folder and normalize it into the `AppModel` every other
 * app-mode stage consumes (validator, emitters, seed, tests).
 *
 * Loading never throws on bad input: zod issues and normalization problems go
 * to `Diagnostics` with a file#pointer, so `app:check` reports everything at once.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, isAbsolute, join, relative } from 'node:path';
import type { z } from 'zod';
import { REPO } from '../manifests';
import { applyDispatch } from './dispatch';
import { Diagnostics, pointer, suggest } from './diagnostics';
import {
  DataManifestSchema,
  ManifestSchema,
  SeedCatalogSchema,
  SeedScenariosSchema,
  SeedUsersSchema,
  StepListSchema,
  WorkflowFileSchema,
  type CheckoutSpec,
  type DispatchSpec,
  type EntitySpec,
  type FrontendSpec,
  type InputField,
  type ManifestSpec,
  type ParamSteps,
  type Predicate,
  type PreSpec,
  type ProcedureSpec,
  type RegistrationSpec,
  type StaySpec,
  type Step,
  type TransitionSpec,
  type WorkflowFile,
} from './schema';

// ── naming helpers (shared by every emitter) ──────────────────────────────────

export const lowerFirst = (s: string): string => (s ? s[0].toLowerCase() + s.slice(1) : s);
export const upperFirst = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s);
export function pluralize(word: string): string {
  if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/i.test(word)) return `${word}es`;
  return `${word}s`;
}
export const kebab = (s: string): string => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
export const humanize = (s: string): string =>
  upperFirst(
    s
      .replace(/^is(?=[A-Z])/, '') // isActive → "Active"
      .replace(/Cents$/, '')
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/_/g, ' ')
      .toLowerCase(),
  );

// ── model types ────────────────────────────────────────────────────────────────

export type ScalarType = 'string' | 'text' | 'int' | 'money' | 'boolean' | 'date' | 'datetime';
export type FieldType = ScalarType | 'enum' | 'relation';

export interface FieldModel {
  name: string;
  type: FieldType;
  optional: boolean;
  unique: boolean;
  default?: string | number | boolean;
  /** enum */
  values?: string[];
  enumName?: string;
  /** relation */
  target?: string;
  fk?: string;
  onDelete?: 'Cascade' | 'Restrict' | 'SetNull' | 'NoAction';
  inverse?: string;
  external?: boolean;
  system: boolean;
}

export interface InverseModel {
  name: string;
  source: string; // model holding the FK
  field: string; // relation field on the source
  fk: string;
  unique: boolean;
}

export interface ScopeBinding {
  role: string;
  principal: string; // principal model (e.g. Customer)
  via: string; // relation field on this entity pointing at the principal ('' for the principal itself, or a row owned `through` another)
  fk: string; // FK column on this entity ('id' for the principal itself)
  /** Owned through this relation's row, which the same role owns: an order's line, through its order. */
  through?: { relation: string; entity: string };
}

/** A role's row ownership, once read: never a straight-to-the-account one (those live only on their entities). */
export type RoleScope = NonNullable<ManifestSpec['backend']['scopes']>[number] & { userField: string };

export type TestInvariant = Extract<NonNullable<EntitySpec['invariants']>[number], { test: unknown }>;

export interface AttachmentRules {
  accept: string[];
  maxMb?: number;
  max: number;
  /** roles that may add files; empty means the roles that may update the record (and its owner) */
  add: string[];
  /** 'uploader', or the roles that may remove anyone's file (the uploader always may) */
  remove: 'uploader' | string[];
}

export interface ChatModel {
  direct: { a: string[]; b: string[] }[];
  groups: string[];
  records: { entity: string; members: string[]; staff: string[]; where: string }[];
  calls: { video: boolean; screen: boolean } | null;
  files: { accept: string[]; maxMb: number };
  where: string;
}

export interface EntityModel {
  name: string;
  delegate: string; // prisma client delegate: orderLine
  plural: string; // OrderLines
  path: string; // order-lines
  expose: 'crud' | 'none';
  audit: boolean;
  fields: FieldModel[];
  field: Map<string, FieldModel>;
  inverses: InverseModel[];
  label: string[];
  system: Set<string>;
  numbering?: { field: string; prefix: string; pad: number; start: number; seq: string };
  unique: string[][];
  api: Record<'list' | 'detail' | 'create' | 'update' | 'delete', string[]>;
  ui: {
    list: string[];
    form: string[];
    search: string[];
    dateField?: string;
    public: string[];
    publicKey?: string;
    /** Declared list filters: query param → field and comparison. */
    filters: Record<string, { field: string; op: 'eq' | 'gte' | 'lte' | 'in' }>;
    /** The field that keeps a hand-made order (a board's cards), when there is one. */
    rank?: string;
  };
  publicWhere?: Predicate;
  detailInclude: Record<string, string[]>;
  invariants: TestInvariant[];
  /** Links between two rows of this entity that may never close a loop: `from` and `to` are relations to one entity. */
  acyclic: { from: string; to: string; message: string }[];
  /** Files on a record, and who may add and remove them. */
  attachments?: AttachmentRules;
  hooks: { afterWrite: Step[]; afterDelete: Step[] };
  workflow?: string;
  states?: string[];
  initial?: string;
  scopes: Map<string, ScopeBinding>;
  spec: EntitySpec;
  where: string;
}

export interface TransitionModel {
  action: string;
  label: string;
  from: string[];
  to: string;
  roles: string[]; // real roles (no 'system')
  system: boolean; // may be fired by triggers/timers
  http: boolean; // has an HTTP route (some non-system role)
  input: Record<string, InputField>;
  pre: PreSpec;
  effects: Step[];
  timeout?: { after: DurationRef; since: string; where?: Predicate };
  note: 'none' | 'optional' | 'required';
  noteMessage?: string;
  requireFields: string[];
  ui: NonNullable<TransitionSpec['ui']>;
  where: string;
}

export interface WorkflowModel {
  name: string;
  label: string;
  subject: string;
  initial: string;
  states: string[];
  final: string[];
  transitions: TransitionModel[];
  transition: Map<string, TransitionModel>;
  file: string;
  where: string;
}

export interface ProcedureModel {
  name: string;
  /** A checked module in specs/<app>/code/api, instead of steps. */
  code?: string;
  kebab: string;
  label: string;
  subject?: string;
  roles: string[];
  when?: string[];
  input: Record<string, InputField>;
  pre: Omit<PreSpec, 'requireNote' | 'requireFields'>;
  steps: Step[];
  returns: ProcedureSpec['returns'];
  ui: NonNullable<ProcedureSpec['ui']>;
  where: string;
}

/** A read's result, described as a pretend read-only entity so a view's field references are checked like any other. */
export interface ReadModel {
  name: string;
  public: boolean;
  roles: string[];
  input: Record<string, { type: 'int' | 'string'; required: boolean }>;
  rows: EntityModel;
  /** The real entity a row's id names, when it has one: a choice of these rows can fill a reference to it. */
  identifies?: string;
}

export type DurationRef = { ms: number } | { setting: string };

export interface SettingModel {
  name: string;
  type: 'int' | 'money' | 'string' | 'boolean' | 'duration';
  value: number | string | boolean;
  label?: string;
  env?: string;
  public: boolean;
}

export interface RoleModel {
  name: string;
  label: string;
  staff: boolean;
  chassis: boolean;
}

export interface AppModel {
  name: string;
  title: string;
  description?: string;
  currency: string;
  locale: string;
  timezone: string;
  webPort: number;
  apiPort: number;
  roles: RoleModel[];
  role: Set<string>;
  groups: Map<string, string[]>;
  scopes: RoleScope[] | undefined;
  settings: Map<string, SettingModel>;
  entities: EntityModel[];
  entity: Map<string, EntityModel>;
  workflows: WorkflowModel[];
  workflow: Map<string, WorkflowModel>;
  procedures: ProcedureModel[];
  procedure: Map<string, ProcedureModel>;
  fragments: Map<string, Step[] | ParamSteps>;
  checkout?: CheckoutSpec & { where: string };
  /** The app's first (default) registration capability — `POST /<app>/account/register`. */
  registration?: RegistrationSpec & { where: string };
  /** Every registration capability, the default first; more than one adds `POST /<app>/account/register/<name>`. */
  registrations: (RegistrationSpec & { where: string })[];
  /** Date-range bookings (`kind: "stay"`). */
  stay?: StaySpec & { where: string };
  /** Chat between people (`backend.chat`), with roles expanded. */
  chat?: ChatModel;
  /** On-demand matching of requests to the nearest free provider (`kind: "dispatch"`). */
  dispatch?: DispatchSpec & { where: string };
  /** Checked TypeScript functions a step can call (`kind: "code"`). */
  functions: Map<string, { file: string; args: string[]; returns: string; where: string }>;
  /** Named reads: rows the server works out, which a view can list (`source: { read }`). */
  reads: Map<string, ReadModel>;
  frontend: FrontendSpec;
  manifest: ManifestSpec;
  seed: { users?: z.infer<typeof SeedUsersSchema>; catalog?: Record<string, unknown>; scenarios?: z.infer<typeof SeedScenariosSchema> };
  specDir: string;
  manifestFile: string;
  /** User back-references added to auth.prisma (identity pins). */
  userInverses: InverseModel[];
}

export const CHASSIS_ROLES = ['ADMIN', 'USER'];
export const RESERVED_MODELS = ['User', 'RefreshToken', 'Notification', 'AppSequence', 'WorkflowEvent', 'Role', 'Option', 'AppAttachment', 'ChatConversation', 'ChatMember', 'ChatMessage', 'ChatReaction'];
export const RESERVED_FIELDS = ['id', 'state', 'createdAt', 'updatedAt', 'createdById', 'updatedById'];

// ── loading ───────────────────────────────────────────────────────────────────

export function resolveSpecDir(app: string, explicit?: string): string {
  if (explicit) return isAbsolute(explicit) ? explicit : join(process.cwd(), explicit);
  return join(REPO, 'specs', app);
}

function readJson(path: string, d: Diagnostics, where: string): unknown {
  const text = readFileSync(path, 'utf8');
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (err) {
    d.error(where, `invalid JSON: ${(err as Error).message}`);
    return undefined;
  }
  for (const dup of duplicateKeys(text)) d.error(`${where}${dup.pointer}`, `duplicate key "${dup.key}" (line ${dup.line}) — JSON keeps only the last one`);
  return value;
}

/** JSON.parse silently keeps the last of two equal keys; find them (with a pointer) instead. */
export function duplicateKeys(text: string): { key: string; pointer: string; line: number }[] {
  const out: { key: string; pointer: string; line: number }[] = [];
  // One frame per open container: its keys so far, or the index for arrays.
  const stack: { keys?: Set<string>; index: number; key?: string }[] = [];
  let expectKey = false;
  let line = 1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\n') line++;
    else if (ch === '"') {
      let j = i + 1;
      let s = '';
      for (; j < text.length && text[j] !== '"'; j++) {
        if (text[j] === '\\') s += text[++j];
        else s += text[j];
      }
      const top = stack[stack.length - 1];
      if (expectKey && top?.keys) {
        const base = stack
          .slice(0, -1)
          .map((f) => (f.keys ? f.key : String(f.index)))
          .join('/');
        if (top.keys.has(s)) out.push({ key: s, pointer: `#/${base ? `${base}/` : ''}${s.replace(/~/g, '~0').replace(/\//g, '~1')}`, line });
        top.keys.add(s);
        top.key = s;
        expectKey = false;
      }
      i = j;
    } else if (ch === '{') {
      stack.push({ keys: new Set(), index: 0 });
      expectKey = true;
    } else if (ch === '[') stack.push({ index: 0 });
    else if (ch === '}' || ch === ']') stack.pop();
    else if (ch === ',') {
      const top = stack[stack.length - 1];
      if (top?.keys) expectKey = true;
      else if (top) top.index++;
    }
  }
  return out;
}

function zodInto<T>(schema: z.ZodType<T>, value: unknown, d: Diagnostics, where: string): T | undefined {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  // Union errors are noisy — keep the deepest issue per path.
  const seen = new Set<string>();
  for (const issue of r.error.issues.flatMap((i) => unwrapUnion(i))) {
    const key = pointer(issue.path);
    if (seen.has(key)) continue;
    seen.add(key);
    d.error(`${where}${key}`, issue.message);
  }
  return undefined;
}

/**
 * A value that fits no option of a union comes back as one "Invalid input" at the union, with each
 * option's own issues inside. Report the issues of the option that got furthest instead; an option
 * that rejected the value's basic type at its root (the `string` of `string | node`) never matched it.
 */
function unwrapUnion(issue: z.core.$ZodIssue, base: readonly PropertyKey[] = []): { path: PropertyKey[]; message: string }[] {
  const path = [...base, ...issue.path];
  if (issue.code !== 'invalid_union' || !issue.errors.length) return [{ path, message: issue.message }];
  const tried = issue.errors.filter((xs) => !xs.every((x) => x.code === 'invalid_type' && x.path.length === 0));
  if (!tried.length) return [{ path, message: issue.message }];
  const reach = (xs: z.core.$ZodIssue[]) => Math.max(...xs.map((x) => x.path.length + (x.code === 'invalid_union' ? 1 : 0)));
  const best = tried.reduce((a, b) => (reach(b) > reach(a) ? b : a));
  return best.flatMap((x) => unwrapUnion(x, path));
}

export interface LoadResult {
  model?: AppModel;
  diagnostics: Diagnostics;
}

/** `scope: 'data'` loads a manifest whose frontend isn't written yet (app:check --scope data). */
export type LoadScope = 'all' | 'data';

export function loadApp(app: string, opts: { specDir?: string; designFrom?: string; scope?: LoadScope; seed?: boolean } = {}): LoadResult {
  const d = new Diagnostics();
  const specDir = resolveSpecDir(app, opts.specDir);
  const rel = (p: string) => relative(specDir, p) || basename(p);
  if (!existsSync(specDir)) {
    d.error(specDir, 'spec folder not found');
    return { diagnostics: d };
  }

  const manifestFile = join(specDir, `${app}.manifest.json`);
  if (!existsSync(manifestFile)) {
    d.error(rel(manifestFile), `missing manifest (expected ${app}.manifest.json)`);
    return { diagnostics: d };
  }
  const manifestRaw = readJson(manifestFile, d, rel(manifestFile));
  // a preview in another app's look (app:gen --design-from): its design and theme, this app's everything else
  if (opts.designFrom && manifestRaw && typeof manifestRaw === 'object') {
    const otherFile = join(resolveSpecDir(opts.designFrom), `${opts.designFrom}.manifest.json`);
    const other = existsSync(otherFile) ? (readJson(otherFile, d, otherFile) as { frontend?: Record<string, unknown> } | undefined) : undefined;
    if (!other?.frontend) d.error(otherFile, `--design-from: no manifest with a frontend for "${opts.designFrom}"`);
    else {
      const fe = (manifestRaw as { frontend?: Record<string, unknown> }).frontend;
      // named styles are words this app's screens use (`@panel`): they stay, over the other design's own styles
      // (which its element presets may use)
      type Design = { styles?: Record<string, string> } & Record<string, unknown>;
      const ownStyles = (fe?.design as Design | undefined)?.styles;
      if (fe) for (const key of ['design', 'theme'] as const) {
        if (other.frontend[key] === undefined) delete fe[key];
        else fe[key] = other.frontend[key];
      }
      if (fe && ownStyles) {
        const borrowed = { ...((fe.design as Design | undefined) ?? {}) };
        borrowed.styles = { ...(borrowed.styles ?? {}), ...ownStyles };
        fe.design = borrowed;
      }
    }
  }
  const manifest = manifestRaw === undefined ? undefined
    : opts.scope === 'data' ? (zodInto(DataManifestSchema, manifestRaw, d, rel(manifestFile)) as ManifestSpec | undefined)
    : zodInto(ManifestSchema, manifestRaw, d, rel(manifestFile));

  const wfDir = join(specDir, 'workflows');
  const workflowFiles: { file: string; spec: WorkflowFile }[] = [];
  if (existsSync(wfDir)) {
    for (const f of readdirSync(wfDir).filter((n) => n.endsWith('.json')).sort()) {
      const path = join(wfDir, f);
      const raw = readJson(path, d, `workflows/${f}`);
      if (raw === undefined) continue;
      const spec = zodInto(WorkflowFileSchema, raw, d, `workflows/${f}`);
      if (spec) workflowFiles.push({ file: `workflows/${f}`, spec });
    }
  }

  const seed: AppModel['seed'] = {};
  // seed: false — the data model alone (app:autoseed rewrites the seed, so a stale one mustn't block it)
  if (opts.seed !== false) {
    const seedDir = join(specDir, 'seed');
    const seedFile = (name: string) => (existsSync(join(seedDir, name)) ? join(seedDir, name) : undefined);
    const usersPath = seedFile('users.json');
    if (usersPath) seed.users = zodInto(SeedUsersSchema, readJson(usersPath, d, 'seed/users.json'), d, 'seed/users.json');
    const catalogPath = seedFile('catalog.json');
    if (catalogPath) {
      const parsed = zodInto(SeedCatalogSchema, readJson(catalogPath, d, 'seed/catalog.json'), d, 'seed/catalog.json');
      if (parsed) {
        const { $schema: _ignored, ...rest } = parsed as Record<string, unknown>;
        seed.catalog = rest;
      }
    }
    const scenariosPath = seedFile('scenarios.json');
    if (scenariosPath) {
      seed.scenarios = zodInto(SeedScenariosSchema, readJson(scenariosPath, d, 'seed/scenarios.json'), d, 'seed/scenarios.json');
      // a step with `each` runs once per item, the item's values over its `with`: every reader sees plain steps
      for (const [si, sc] of (seed.scenarios?.scenarios ?? []).entries()) {
        sc.steps = sc.steps.flatMap((s, i) => {
          if (!s.each) return [s];
          if (s.save) d.error(`seed/scenarios.json#/scenarios/${si}/steps/${i}/save`, 'a step with `each` runs several times; it can\'t `save` one result');
          const { each, ...one } = s;
          return each.map((item) => ({ ...one, with: { ...(one.with ?? {}), ...item } }));
        });
      }
    }
  }

  if (!manifest || !d.ok) return { diagnostics: d };
  if (manifest.app.name !== app) {
    d.error(`${rel(manifestFile)}#/app/name`, `app.name "${manifest.app.name}" must equal the spec folder name "${app}"`);
  }
  const model = normalize(manifest, workflowFiles, seed, specDir, rel(manifestFile), d);
  return { model, diagnostics: d };
}

// ── normalization ─────────────────────────────────────────────────────────────

export const SHORTHAND_RE = /^(string|text|int|money|boolean|date|datetime)(!unique)?(\?)?(?:=(.*))?$/;

function parseShorthand(name: string, raw: string, d: Diagnostics, where: string): FieldModel | undefined {
  const m = SHORTHAND_RE.exec(raw);
  if (!m) {
    d.error(where, `"${raw}" is not a field shorthand: <string|text|int|money|boolean|date|datetime>[!unique][?][=default]`);
    return undefined;
  }
  const [, type, uniqueMark, optionalMark, def] = m;
  const field: FieldModel = { name, type: type as ScalarType, optional: !!optionalMark, unique: !!uniqueMark, system: false };
  if (def !== undefined) {
    if (type === 'int' || type === 'money') {
      if (!/^-?\d+$/.test(def)) d.error(where, `default "${def}" is not an integer`);
      field.default = Number(def);
    } else if (type === 'boolean') {
      if (def !== 'true' && def !== 'false') d.error(where, `default "${def}" must be true or false`);
      field.default = def === 'true';
    } else if (type === 'date' || type === 'datetime') {
      if (def !== 'now') d.error(where, `only "=now" is supported as a ${type} default`);
      field.default = 'now';
    } else {
      field.default = def;
    }
  }
  return field;
}

/** Expand "A|B|@GROUP" into role names. `system` passes through. */
export function expandRoles(expr: string, groups: Map<string, string[]>, d?: Diagnostics, where = ''): string[] {
  const out: string[] = [];
  for (const raw of expr.split('|').map((s) => s.trim()).filter(Boolean)) {
    if (raw.startsWith('@')) {
      const g = groups.get(raw.slice(1));
      if (!g) d?.error(where, `unknown role group "${raw}"`);
      else out.push(...g);
    } else out.push(raw);
  }
  return [...new Set(out)];
}

export function parseDuration(raw: string): number | undefined {
  const m = /^(-)?P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(raw);
  if (!m || raw === 'P' || raw === 'PT' || raw === '-P') return undefined;
  const [, neg, dd, hh, mm, ss] = m;
  const ms = ((+(dd ?? 0) * 24 + +(hh ?? 0)) * 60 + +(mm ?? 0)) * 60_000 + +(ss ?? 0) * 1000;
  return neg ? -ms : ms;
}

export function durationRef(raw: string, settings: Map<string, SettingModel>, d: Diagnostics, where: string): DurationRef | undefined {
  if (raw.startsWith('$settings.')) {
    const key = raw.slice('$settings.'.length);
    const s = settings.get(key);
    if (!s) d.error(where, `unknown setting "${key}"`);
    else if (s.type !== 'duration') d.error(where, `setting "${key}" is ${s.type}, expected a duration`);
    return { setting: key };
  }
  const ms = parseDuration(raw);
  if (ms === undefined) {
    d.error(where, `"${raw}" is not an ISO-8601 duration like PT30M or P30D`);
    return undefined;
  }
  return { ms };
}

function normalize(
  manifest: ManifestSpec,
  workflowFiles: { file: string; spec: WorkflowFile }[],
  seed: AppModel['seed'],
  specDir: string,
  manifestFile: string,
  d: Diagnostics,
): AppModel {
  const M = manifestFile;
  const be = manifest.backend;

  // roles + groups
  const roles: RoleModel[] = [
    { name: 'ADMIN', label: 'Administrator', staff: true, chassis: true },
    { name: 'USER', label: 'User', staff: false, chassis: true },
  ];
  for (const [i, r] of be.roles.entries()) {
    if (CHASSIS_ROLES.includes(r.name)) d.error(`${M}#/backend/roles/${i}`, `${r.name} is a chassis role — don't redeclare it`);
    else if (r.name === 'SYSTEM') d.error(`${M}#/backend/roles/${i}`, 'SYSTEM is reserved for the system actor');
    else roles.push({ name: r.name, label: r.label, staff: r.staff, chassis: false });
  }
  const role = new Set(roles.map((r) => r.name));
  const groups = new Map<string, string[]>();
  for (const [g, expr] of Object.entries(be.groups ?? {})) groups.set(g, expr.split('|').map((s) => s.trim()));
  // Resolve nested groups after all are known.
  for (const [g] of groups) groups.set(g, expandRoles(groups.get(g)!.join('|'), groups, d, `${M}#/backend/groups/${g}`));
  for (const [g, members] of groups) {
    for (const m of members) if (!role.has(m)) d.error(`${M}#/backend/groups/${g}`, `unknown role "${m}"`);
  }
  const roleList = (expr: string | undefined, where: string, allowSystem = false): string[] => {
    if (!expr) return [];
    const list = expandRoles(expr, groups, d, where);
    for (const r of list) {
      if (r === 'system' && allowSystem) continue;
      if (!role.has(r)) d.error(where, `unknown role "${r}"`);
    }
    return list;
  };

  // settings
  const settings = new Map<string, SettingModel>();
  for (const [name, s] of Object.entries(be.settings ?? {})) {
    const where = `${M}#/backend/settings/${name}`;
    const t = s.type;
    const v = s.value;
    if ((t === 'int' || t === 'money') && (typeof v !== 'number' || !Number.isInteger(v))) d.error(where, 'value must be an integer');
    if (t === 'boolean' && typeof v !== 'boolean') d.error(where, 'value must be a boolean');
    if ((t === 'string' || t === 'duration') && typeof v !== 'string') d.error(where, 'value must be a string');
    if (t === 'duration' && typeof v === 'string' && parseDuration(v) === undefined) d.error(where, `"${v}" is not an ISO-8601 duration`);
    settings.set(name, { name, type: t, value: v, label: s.label, env: s.env, public: !!s.public });
  }

  // entities
  const entities: EntityModel[] = [];
  for (const [i, spec] of be.entities.entries()) {
    const where = `${M}#/backend/entities/${i}`;
    if (RESERVED_MODELS.includes(spec.model)) d.error(where, `model name "${spec.model}" is reserved`);
    const fields: FieldModel[] = [];
    for (const [name, def] of Object.entries(spec.fields)) {
      const fw = `${where}/fields/${name}`;
      if (RESERVED_FIELDS.includes(name)) {
        d.error(fw, `field name "${name}" is reserved (generated automatically)`);
        continue;
      }
      if (typeof def === 'string') {
        const f = parseShorthand(name, def, d, fw);
        if (f) fields.push(f);
      } else if ('values' in def) {
        if (def.default && !def.values.includes(def.default)) d.error(fw, `default "${def.default}" is not one of the values`);
        fields.push({
          name,
          type: 'enum',
          optional: !!def.optional,
          unique: false,
          values: def.values,
          enumName: `${spec.model}${upperFirst(name)}`,
          default: def.default,
          system: false,
        });
      } else {
        const optional = !!def.optional || def.onDelete === 'SetNull';
        fields.push({
          name,
          type: 'relation',
          optional,
          unique: !!def.unique,
          target: def.relation,
          fk: `${name}Id`,
          onDelete: def.onDelete,
          inverse: def.inverse,
          external: def.relation === 'User',
          system: false,
        });
      }
    }
    // a hand-kept order: the field is the compiler's to add when the spec only says `rank: true` (or names one it lacks)
    const rankName = spec.ui?.rank === true ? 'rank' : spec.ui?.rank;
    if (rankName) {
      const have = fields.find((f) => f.name === rankName);
      if (!have) fields.push({ name: rankName, type: 'string', optional: true, unique: false, system: true });
      else if (have.type !== 'string' || !have.optional) d.error(`${where}/ui/rank`, `"${rankName}" keeps an order: it must be an optional string field ("string?"), or leave it out and the compiler adds it`);
    }
    const field = new Map(fields.map((f) => [f.name, f]));
    const system = new Set(spec.system ?? []);
    if (rankName) system.add(rankName);
    for (const s of system) {
      const f = field.get(s);
      if (!f) d.error(`${where}/system`, `unknown field "${s}"`);
      else f.system = true;
    }
    const stringFields = fields.filter((f) => f.type === 'string').map((f) => f.name);
    const label =
      spec.label ??
      (['name', 'title', 'code', 'label', 'number'].filter((n) => field.has(n)).slice(0, 1).length
        ? ['name', 'title', 'code', 'label', 'number'].filter((n) => field.has(n)).slice(0, 1)
        : stringFields.slice(0, 1));
    const api = {
      list: roleList(spec.api?.list, `${where}/api/list`),
      detail: roleList(spec.api?.detail, `${where}/api/detail`),
      create: roleList(spec.api?.create, `${where}/api/create`),
      update: roleList(spec.api?.update, `${where}/api/update`),
      delete: roleList(spec.api?.delete, `${where}/api/delete`),
    };
    const writable = fields.filter((f) => !f.system).map((f) => f.name);
    entities.push({
      name: spec.model,
      delegate: lowerFirst(spec.model),
      plural: pluralize(spec.model),
      path: kebab(pluralize(spec.model)),
      expose: spec.expose ?? 'crud',
      audit: !!spec.audit,
      fields,
      field,
      inverses: [],
      label: label.length ? label : ['id'],
      system,
      numbering: spec.numbering
        ? { ...spec.numbering, start: spec.numbering.start ?? 1, seq: lowerFirst(spec.model) }
        : undefined,
      unique: spec.unique ?? [],
      api,
      ui: {
        list: spec.ui?.list ?? [...label, ...fields.filter((f) => !label.includes(f.name)).map((f) => f.name)].slice(0, 6),
        form: spec.ui?.form ?? writable,
        search: spec.ui?.search ?? stringFields.slice(0, 3),
        dateField: spec.ui?.dateField,
        public: spec.ui?.public ?? [],
        publicKey: spec.ui?.publicKey ?? (field.get('slug')?.unique ? 'slug' : undefined),
        filters: spec.ui?.filters ?? {},
        rank: rankName,
      },
      publicWhere: spec.publicWhere,
      detailInclude: spec.detail?.include ?? {},
      invariants: (spec.invariants ?? []).filter((x): x is TestInvariant => 'test' in x),
      acyclic: (spec.invariants ?? []).flatMap((x) => ('acyclic' in x ? [{ ...x.acyclic, message: x.message ?? 'That would make a loop' }] : [])),
      attachments: spec.attachments
        ? (() => {
            const a = spec.attachments === true ? {} : spec.attachments;
            return {
              accept: a.accept ?? ['image', 'pdf'],
              maxMb: a.maxMb,
              max: a.max ?? 20,
              add: a.add ? roleList(a.add, `${where}/attachments/add`) : [],
              remove: a.remove === undefined || a.remove === 'uploader' ? ('uploader' as const) : roleList(a.remove, `${where}/attachments/remove`),
            };
          })()
        : undefined,
      hooks: { afterWrite: spec.hooks?.afterWrite ?? [], afterDelete: spec.hooks?.afterDelete ?? [] },
      scopes: new Map(),
      spec,
      where,
    });
  }
  const entity = new Map(entities.map((e) => [e.name, e]));
  if (entity.size !== entities.length) d.error(`${M}#/backend/entities`, 'duplicate model names');

  // relations → inverses (+ User identity back-references)
  const userInverses: InverseModel[] = [];
  for (const e of entities) {
    for (const f of e.fields) {
      if (f.type !== 'relation') continue;
      const fw = `${e.where}/fields/${f.name}`;
      const inv: InverseModel = {
        name: f.inverse ?? (f.unique ? lowerFirst(e.name) : lowerFirst(pluralize(e.name))),
        source: e.name,
        field: f.name,
        fk: f.fk!,
        unique: f.unique,
      };
      if (f.external) {
        if (userInverses.some((u) => u.name === inv.name)) d.error(fw, `User already has a back-relation "${inv.name}" — set "inverse"`);
        userInverses.push(inv);
        continue;
      }
      const target = entity.get(f.target!);
      if (!target) {
        d.error(fw, `unknown relation target "${f.target}"`);
        continue;
      }
      if (target.inverses.some((x) => x.name === inv.name) || target.field.has(inv.name)) {
        d.error(fw, `${target.name} already has a member named "${inv.name}" — set a distinct "inverse"`);
      }
      target.inverses.push(inv);
      if (f.onDelete === 'SetNull' && !f.optional) d.error(fw, 'onDelete SetNull requires an optional relation');
    }
  }

  // a loop check reads two relations to one entity; files on a record read who may add them
  for (const e of entities) {
    for (const [i, a] of e.acyclic.entries()) {
      const w = `${e.where}/invariants`;
      const from = e.field.get(a.from);
      const to = e.field.get(a.to);
      if (!from || from.type !== 'relation') d.error(`${w}/${i}/acyclic/from`, `${e.name} has no relation "${a.from}"`);
      if (!to || to.type !== 'relation') d.error(`${w}/${i}/acyclic/to`, `${e.name} has no relation "${a.to}"`);
      if (from?.target && to?.target && from.target !== to.target) d.error(`${w}/${i}/acyclic`, `"${a.from}" and "${a.to}" must point at the same entity (${from.target} and ${to.target} differ)`);
    }
    if (e.ui.rank && e.expose === 'none') d.warn(`${e.where}/ui/rank`, `${e.name} has no API, so nothing can move it`);
  }

  // scopes
  const scopedRoles = new Set<string>();
  for (const [si, s] of (be.scopes ?? []).entries()) {
    const where = `${M}#/backend/scopes/${si}`;
    if (scopedRoles.has(s.role)) d.error(`${where}/role`, `role ${s.role} has a second scope; a role has one principal`);
    scopedRoles.add(s.role);
    if (!role.has(s.role)) d.error(where, `unknown role "${s.role}"`);
    // "User": the rows point straight at the signed-in account, so there is no profile row to look up
    const toAccount = s.principal === 'User';
    if (!toAccount) {
      const principal = entity.get(s.principal);
      if (!principal) {
        d.error(where, `unknown principal "${s.principal}"`);
        continue;
      }
      const uf = s.userField ? principal.field.get(s.userField) : undefined;
      if (!uf || uf.type !== 'relation' || !uf.external) d.error(where, `${s.principal}.${s.userField ?? '(userField)'} must be a relation to User`);
      principal.scopes.set(s.role, { role: s.role, principal: s.principal, via: '', fk: 'id' });
    }
    for (const [ei, ent] of s.entities.entries()) {
      const e = entity.get(ent.entity);
      if (!e) {
        d.error(`${where}/entities/${ei}`, `unknown entity "${ent.entity}"`);
        continue;
      }
      const bound = e.scopes.get(s.role);
      if (bound) d.error(`${where}/entities/${ei}`, `${ent.entity} is already scoped for ${s.role} via "${bound.via || bound.through?.relation}"; a role owns a row through one relation`);
      if ('through' in ent) {
        const rel = e.field.get(ent.through);
        const parent = rel?.type === 'relation' && !rel.external ? entity.get(rel.target!) : undefined;
        if (!rel || !parent) {
          d.error(`${where}/entities/${ei}`, `${ent.entity}.${ent.through} must be a relation to a record this role owns`);
          continue;
        }
        if (!parent.scopes.has(s.role)) {
          d.error(`${where}/entities/${ei}`, `${ent.entity} is owned through ${parent.name}, which ${s.role} doesn't own yet: put ${parent.name} earlier in this scope`);
          continue;
        }
        e.scopes.set(s.role, { role: s.role, principal: s.principal, via: '', fk: rel.fk!, through: { relation: ent.through, entity: parent.name } });
        continue;
      }
      const via = e.field.get(ent.via);
      if (!via || via.type !== 'relation' || (toAccount ? !via.external : via.external || via.target !== s.principal)) {
        d.error(`${where}/entities/${ei}`, `${ent.entity}.${ent.via} must be a relation to ${s.principal}`);
        continue;
      }
      e.scopes.set(s.role, { role: s.role, principal: s.principal, via: ent.via, fk: via.fk! });
    }
  }

  // workflow files
  const fragments = new Map<string, Step[] | ParamSteps>();
  const fragmentWhere = new Map<string, string>();
  const addFragments = (frags: Record<string, Step[] | ParamSteps> | undefined, file: string) => {
    for (const [name, steps] of Object.entries(frags ?? {})) {
      if (fragments.has(name)) d.error(`${file}#/fragments/${name}`, `fragment "${name}" also defined in ${fragmentWhere.get(name)}`);
      fragments.set(name, steps);
      fragmentWhere.set(name, file);
    }
  };
  for (const { file, spec } of workflowFiles) {
    if (spec.kind === 'stateMachine' || spec.kind === 'procedures' || spec.kind === 'fragments') addFragments(spec.fragments, file);
  }
  /** A fragment's steps with its params filled in: a whole "{@name}" string becomes the value, an embedded one its text. */
  const fill = (name: string, frag: ParamSteps, given: Record<string, unknown>, where: string): Step[] | undefined => {
    const at = `${fragmentWhere.get(name)}#/fragments/${name}`;
    for (const k of Object.keys(given)) if (!(k in frag.params)) d.error(`${where}/with/${k}`, `fragment "${name}" has no param "${k}"${suggest(k, Object.keys(frag.params))}`);
    const values: Record<string, unknown> = {};
    for (const [k, spec] of Object.entries(frag.params)) {
      const v = given[k] ?? spec.default;
      if (v === undefined) d.error(`${where}/with`, `fragment "${name}" needs param "${k}"${spec.doc ? ` (${spec.doc})` : ''}`);
      else values[k] = v;
    }
    const text = (s: string) =>
      s.replace(/\{@([A-Za-z][A-Za-z0-9_]*)\}/g, (m, p: string) => {
        if (p in values) return typeof values[p] === 'string' ? (values[p] as string) : JSON.stringify(values[p]);
        if (!(p in frag.params)) d.error(at, `"{@${p}}" is not a param of fragment "${name}"${suggest(p, Object.keys(frag.params))}`);
        return m;
      });
    const sub = (x: unknown): unknown => {
      if (typeof x === 'string') {
        const whole = /^\{@([A-Za-z][A-Za-z0-9_]*)\}$/.exec(x);
        return whole && whole[1] in values ? values[whole[1]] : text(x);
      }
      if (Array.isArray(x)) return x.map(sub);
      if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [text(k), sub(v)]));
      return x;
    };
    const parsed = StepListSchema.safeParse(sub(frag.steps));
    if (!parsed.success) {
      for (const issue of parsed.error.issues.slice(0, 5)) d.error(`${at}/steps/${issue.path.join('/')}`, `${issue.message} (with this use's params: ${where})`);
      return undefined;
    }
    return parsed.data;
  };
  const inline = (steps: Step[], where: string, stack: string[] = []): Step[] => {
    const out: Step[] = [];
    for (const [i, s] of steps.entries()) {
      if ('use' in s) {
        const w = `${where}/${i}`;
        const frag = fragments.get(s.use);
        if (!frag) {
          d.error(w, `unknown fragment "${s.use}"${suggest(s.use, fragments.keys())}`);
          continue;
        }
        if (stack.includes(s.use)) {
          d.error(w, `fragment "${s.use}" is recursive (${[...stack, s.use].join(' → ')})`);
          continue;
        }
        const at = `${fragmentWhere.get(s.use)}#/fragments/${s.use}`;
        if (Array.isArray(frag)) {
          if (s.with) d.error(`${w}/with`, `fragment "${s.use}" takes no params (give it \`params\` and \`steps\`)`);
          out.push(...inline(frag, at, [...stack, s.use]));
          continue;
        }
        const filled = fill(s.use, frag, s.with ?? {}, w);
        if (filled) out.push(...inline(filled, `${at}/steps`, [...stack, s.use]));
      } else if ('each' in s) out.push({ ...s, do: inline(s.do, where, stack) });
      else if ('if' in s) out.push({ ...s, then: inline(s.then, where, stack), ...(s.else ? { else: inline(s.else, where, stack) } : {}) });
      else if ('charge' in s)
        out.push({ charge: { ...s.charge, onSuccess: inline(s.charge.onSuccess, where, stack), onFailure: inline(s.charge.onFailure, where, stack) } });
      else out.push(s);
    }
    return out;
  };

  const workflows: WorkflowModel[] = [];
  const procedures: ProcedureModel[] = [];
  let checkout: AppModel['checkout'];
  const registrations: AppModel['registrations'] = [];
  let stay: AppModel['stay'];
  let dispatch: AppModel['dispatch'];
  const functions: AppModel['functions'] = new Map();
  const procedureOf = (p: ProcedureSpec, where: string): ProcedureModel => ({
    name: p.name,
    kebab: kebab(p.name),
    label: p.label,
    subject: p.subject,
    roles: roleList(p.roles, `${where}/roles`),
    when: p.when,
    input: p.input ?? {},
    pre: p.pre ?? {},
    steps: inline(p.steps ?? [], `${where}/steps`),
    code: p.code,
    returns: p.returns,
    ui: p.ui ?? {},
    where,
  });

  for (const { file, spec } of workflowFiles) {
    if (spec.kind === 'stateMachine') {
      const where = `${file}#`;
      const subject = entity.get(spec.subject);
      if (!subject) d.error(`${file}#/subject`, `unknown entity "${spec.subject}"`);
      else if (subject.workflow) d.error(`${file}#/subject`, `${spec.subject} already has workflow "${subject.workflow}" (one state machine per entity)`);
      const states = spec.states;
      if (new Set(states).size !== states.length) d.error(`${file}#/states`, 'duplicate states');
      if (!states.includes(spec.initial)) d.error(`${file}#/initial`, `initial "${spec.initial}" is not a state`);
      const final = spec.final ?? [];
      for (const f of final) if (!states.includes(f)) d.error(`${file}#/final`, `"${f}" is not a state`);
      const transitions: TransitionModel[] = [];
      for (const [ti, t] of spec.transitions.entries()) {
        const tw = `${file}#/transitions/${ti}`;
        const all = roleList(t.roles, `${tw}/roles`, true);
        const realRoles = all.filter((r) => r !== 'system');
        const from = Array.isArray(t.from) ? t.from : [t.from];
        for (const s of [...from, t.to]) if (!states.includes(s)) d.error(tw, `"${s}" is not a state of ${spec.name}`);
        transitions.push({
          action: t.action,
          label: t.label ?? humanize(t.action),
          from,
          to: t.to,
          roles: realRoles,
          system: all.includes('system'),
          http: realRoles.length > 0,
          input: t.input ?? {},
          pre: t.pre ?? {},
          effects: inline(t.effects ?? [], `${tw}/effects`),
          timeout: t.timeout
            ? (() => {
                const after = durationRef(t.timeout!.after, settings, d, `${tw}/timeout/after`);
                return after ? { after, since: t.timeout!.since, where: t.timeout!.where } : undefined;
              })()
            : undefined,
          note: t.pre?.requireNote ? 'required' : realRoles.length ? 'optional' : 'none',
          noteMessage: typeof t.pre?.requireNote === 'string' ? t.pre.requireNote : undefined,
          requireFields: t.pre?.requireFields ?? [],
          ui: t.ui ?? {},
          where: tw,
        });
      }
      const wf: WorkflowModel = {
        name: spec.name,
        label: spec.label ?? humanize(spec.name),
        subject: spec.subject,
        initial: spec.initial,
        states,
        final,
        transitions,
        transition: new Map(transitions.map((t) => [t.action, t])),
        file,
        where,
      };
      if (wf.transition.size !== transitions.length) d.error(`${file}#/transitions`, 'duplicate action names');
      workflows.push(wf);
      if (subject && !subject.workflow) {
        subject.workflow = wf.name;
        subject.states = states;
        subject.initial = spec.initial;
      }
      for (const [pi, p] of (spec.procedures ?? []).entries()) procedures.push(procedureOf(p, `${file}#/procedures/${pi}`));
    } else if (spec.kind === 'procedures') {
      for (const [pi, p] of spec.procedures.entries()) procedures.push(procedureOf(p, `${file}#/procedures/${pi}`));
    } else if (spec.kind === 'checkout') {
      if (checkout) d.error(`${file}#`, `a second checkout capability (first: ${checkout.where})`);
      checkout = {
        ...spec,
        stock: { ...spec.stock, onLine: inline(spec.stock.onLine ?? [], `${file}#/stock/onLine`) },
        after: inline(spec.after ?? [], `${file}#/after`),
        where: file,
      };
    } else if (spec.kind === 'stay') {
      if (stay) d.error(`${file}#`, `a second stay capability (first: ${stay.where})`);
      stay = { ...spec, where: file };
    } else if (spec.kind === 'code') {
      for (const fn of spec.functions ?? []) {
        if (functions.has(fn.name)) d.error(`${file}#/functions`, `a second function named "${fn.name}"`);
        functions.set(fn.name, { file: fn.file, args: fn.args, returns: fn.returns, where: file });
      }
    } else if (spec.kind === 'dispatch') {
      if (dispatch) d.error(`${file}#`, `a second dispatch capability (first: ${dispatch.where})`);
      dispatch = { ...spec, where: file };
    } else if (spec.kind === 'registration') {
      const same = registrations.find((r) => r.name === spec.name);
      if (same) d.error(`${file}#/name`, `a second registration named "${spec.name}" (first: ${same.where})`);
      registrations.push({ ...spec, after: inline(spec.after ?? [], `${file}#/after`), where: file });
    }
  }
  const defaults = registrations.filter((r) => r.default);
  if (defaults.length > 1) d.error(`${defaults[1].where}#/default`, `two default registrations (${defaults.map((r) => r.name).join(', ')})`);
  if (defaults.length) registrations.sort((a, b) => Number(!!b.default) - Number(!!a.default));
  const workflow = new Map(workflows.map((w) => [w.name, w]));
  if (workflow.size !== workflows.length) d.error('workflows', 'duplicate workflow names');
  const procedure = new Map(procedures.map((p) => [p.name, p]));
  if (procedure.size !== procedures.length) {
    const seen = new Set<string>();
    for (const p of procedures) {
      if (seen.has(p.name)) d.error(p.where, `duplicate procedure name "${p.name}"`);
      seen.add(p.name);
    }
  }

  // inline fragments inside entity hooks too
  for (const e of entities) {
    e.hooks.afterWrite = inline(e.hooks.afterWrite, `${e.where}/hooks/afterWrite`);
    e.hooks.afterDelete = inline(e.hooks.afterDelete, `${e.where}/hooks/afterDelete`);
  }

  const built: AppModel = {
    name: manifest.app.name,
    title: manifest.app.title,
    description: manifest.app.description,
    currency: manifest.app.currency,
    locale: manifest.app.locale ?? 'en-US',
    timezone: manifest.app.timezone ?? 'UTC',
    webPort: manifest.app.dev?.webPort ?? 3300,
    apiPort: manifest.app.dev?.apiPort ?? 3301,
    roles,
    role,
    groups,
    scopes: be.scopes?.filter((s) => s.principal !== 'User').map((s) => ({ ...s, userField: s.userField ?? 'user' })),
    settings,
    entities,
    entity,
    workflows,
    workflow,
    procedures,
    procedure,
    fragments,
    checkout,
    registration: registrations[0],
    registrations,
    stay,
    dispatch,
    functions,
    reads: new Map(),
    frontend: manifest.frontend,
    manifest,
    seed,
    specDir,
    manifestFile: M,
    userInverses,
    chat: be.chat
      ? (() => {
          const c = be.chat!;
          const w = `${M}#/backend/chat`;
          const files = c.files === false ? { accept: [], maxMb: 0 } : c.files === true || c.files === undefined ? { accept: ['image', 'pdf', 'office', 'text'], maxMb: 20 } : { accept: c.files.accept ?? ['image', 'pdf', 'office', 'text'], maxMb: c.files.maxMb ?? 20 };
          const calls = c.calls === undefined || c.calls === false ? null : c.calls === true ? { video: true, screen: true } : { video: c.calls.video ?? true, screen: c.calls.screen ?? true };
          return {
            direct: (c.direct ?? []).map((r, i) => (Array.isArray(r) ? { a: roleList(r[0], `${w}/direct/${i}/0`), b: roleList(r[1], `${w}/direct/${i}/1`) } : { a: roleList(r, `${w}/direct/${i}`), b: roleList(r, `${w}/direct/${i}`) })),
            groups: c.groups ? roleList(c.groups, `${w}/groups`) : [],
            records: (c.records ?? []).map((r, i) => {
              if (!entity.has(r.entity)) d.error(`${w}/records/${i}/entity`, `unknown entity "${r.entity}"`);
              return { entity: r.entity, members: r.members, staff: r.staff ? roleList(r.staff, `${w}/records/${i}/staff`) : [], where: `${w}/records/${i}` };
            }),
            calls,
            files,
            where: w,
          };
        })()
      : undefined,
  };
  applyDispatch(built, d);
  return built;
}

/**
 * The key of a record that is one per user — a unique relation to User, like a customer's profile — or undefined.
 * A page may load the signed-in user's own one (`load: { me: { principal } }`): the API answers `me/<entity>` by it.
 */
export function ownRecordKey(e: EntityModel): string | undefined {
  return e.fields.find((f) => f.type === 'relation' && f.target === 'User' && f.unique)?.fk;
}

/** Roles a role-expression grants, for the manifest side (no 'system'). */
export function rolesOf(model: AppModel, expr: string | undefined): string[] {
  if (!expr || expr === 'public') return [];
  return expandRoles(expr, model.groups).filter((r) => r !== 'system');
}
