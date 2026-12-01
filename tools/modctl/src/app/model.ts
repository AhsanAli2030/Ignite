/**
 * Load an app spec folder and normalize it into the `AppModel` every other
 * app-mode stage consumes (validator, emitters, seed, tests).
 *
 * Loading never throws on bad input: zod issues and normalization problems go
 * to `Diagnostics` with a file#pointer, so `app:check` reports everything at once.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, isAbsolute, join, relative } from 'node:path';
import type { z } from 'zod';
import { REPO } from '../manifests';
import { checkTypedComputed, inferComputedTypes } from './derived';
import { applyDispatch } from './dispatch';
import { Diagnostics, pointer, suggest } from './diagnostics';
import { integrationsAsked, refusal } from './integrations';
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
  type Expr,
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

export type ScalarType = 'string' | 'text' | 'int' | 'money' | 'boolean' | 'date' | 'datetime' | 'decimal' | 'json';
/**
 * How a field is stored. Besides the scalars: `list` (several values in one field: tags, weekdays, photos — D3),
 * `file` (an uploaded file or image — D4), `geo` (a point on the map — D9) and `secret` (kept hashed, never read
 * back — D7).
 */
export type FieldType = ScalarType | 'enum' | 'relation' | 'list' | 'file' | 'geo' | 'secret';
/** What a value means on top of how it is stored: it is checked, shown and edited accordingly (D6–D10). */
export type FieldKind = 'email' | 'url' | 'phone' | 'color' | 'slug' | 'code' | 'time' | 'duration' | 'percent' | 'markdown' | 'richtext' | 'address' | 'image' | 'signature' | 'recurrence' | 'video' | 'audio' | 'pdf' | 'source' | 'area' | 'form';

/** A value the server keeps (D13): worked out from the row itself, or totalled over a child list. */
export type DerivedModel =
  | { kind: 'computed'; expr: Expr }
  | {
      kind: 'rollup';
      agg: 'count' | 'sum' | 'min' | 'max' | 'avg';
      /** the child list on this entity (an inverse relation) */
      inverse: string;
      /** the child entity and its key to this one */
      child: string;
      fk: string;
      /** the child field totalled (not for count) */
      field?: string;
      where?: Predicate;
    };

export interface FieldModel {
  /** A1: the row's workspace (a relation the server fills in) */
  tenantKey?: boolean;
  name: string;
  type: FieldType;
  optional: boolean;
  unique: boolean;
  default?: string | number | boolean;
  /** what the value means (an email, a slug, a percent …) */
  kind?: FieldKind;
  /** list: what each item is (`file` items may be images: `kind`) */
  of?: 'string' | 'int' | 'enum' | 'file';
  /** relation: many-to-many (D11) */
  many?: boolean;
  /** decimal: digits in all, and after the point */
  precision?: number;
  scale?: number;
  /** code: how many characters a generated code has */
  length?: number;
  /** slug: the field it is made from */
  from?: string;
  /** relation: to the same entity, making a tree (D12) */
  tree?: boolean;
  /** many-to-many: filled from the #hashtags in this text field (P9) */
  fromText?: string;
  /** S9: a money field kept in 64 bits (`app.money: "int64"`) */
  big?: boolean;
  /** D13: kept by the server */
  derived?: DerivedModel;
  /** D14: a default the server works out on create (`$actor`, `now+P3D`, `today`, `$settings.x`) */
  dynamicDefault?: { actor?: true; base?: 'now' | 'today'; offsetMs?: number; setting?: string };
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
  /** A4: the roles that may see this field (undefined: everyone who may read the record) */
  see?: string[];
  /** A4: the roles that may set it (undefined: whoever may write the record and see it) */
  edit?: string[];
}

export interface InverseModel {
  name: string;
  source: string; // model holding the FK
  field: string; // relation field on the source
  fk: string;
  unique: boolean;
  /** the other side of a many-to-many: a list with no key on either row */
  many?: boolean;
}

export interface ScopeBinding {
  role: string;
  principal: string; // principal model (e.g. Customer)
  via: string; // relation field on this entity pointing at the principal ('' for the principal itself, or a row owned `through` another)
  fk: string; // FK column on this entity ('id' for the principal itself)
  /** Owned through this relation's row, which the same role owns: an order's line, through its order. */
  through?: { relation: string; entity: string };
  /**
   * A2: a row is the role's when any of these relation paths ends at its principal. `rels` are the hops before the
   * last one, `fk` the last hop's key (on the entity the hops reach); `direct` when there are no hops before it.
   */
  paths?: { rels: string[]; fk: string; direct: boolean }[];
  /** Every person of the role reads every row; ownership limits only changes, deletes and moves. */
  reads?: 'all';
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
  /** P3: every write goes into the audit log, with what changed */
  auditLog: boolean;
  /** L9: an edit must say which version it saw */
  version: boolean;
  /** A1: its rows belong to one workspace (a `workspace` relation the server fills in) */
  tenant?: boolean;
  /** A1: it is the workspace entity itself */
  tenantRoot?: boolean;
  /** P5: deleting moves a row to the trash (`trashedAt`); kept this long (ms), or until emptied (null) */
  trash?: { keepMs: number | null };
  /** P14: brought in from spreadsheets (matched by `key`, when it has one) */
  import?: { key?: string };
  /** A5: shared with people and/or by links (the longest a link lasts, ms) */
  share?: { people: boolean; linkMs: number | null };
  /** L15: child lists written with the record (back-relation name, child entity, the child's relation to it) */
  children?: { key: string; entity: string; field: string }[];
  /** P6: comments on each record: who writes them (empty: whoever may open it), and the edit window */
  comments?: { roles: string[]; editMs: number };
  fields: FieldModel[];
  field: Map<string, FieldModel>;
  inverses: InverseModel[];
  label: string[];
  system: Set<string>;
  numbering?: { field: string; prefix: string; pad: number; start: number; seq: string; per?: 'year' | string };
  unique: string[][];
  /** D16: extra indexes (columns) */
  indexes: string[][];
  /** D16/P10: full-text search over these fields, through a `searchText` column */
  fulltext: string[];
  /** D12: the tree relation, when the entity has one (rows get `treePath` and `treeDepth`) */
  tree?: string;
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
  /** A3: the rows a role may see at all, by role (groups expanded) */
  rows: Map<string, Predicate>;
  detailInclude: Record<string, string[]>;
  invariants: TestInvariant[];
  /** Links between two rows of this entity that may never close a loop: `from` and `to` are relations to one entity. */
  acyclic: { from: string; to: string; message: string }[];
  /** Files on a record, and who may add and remove them. */
  attachments?: AttachmentRules;
  hooks: { afterWrite: Step[]; afterDelete: Step[]; onCreate: Step[]; onUpdate: Step[]; onDelete: Step[]; onChange: Record<string, Step[]> };
  workflow?: string;
  states?: string[];
  initial?: string;
  /** D15: its other state machines, each moving an enum field */
  machines?: string[];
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
  /** fires once the record's `since` date field plus `after` has passed (`after` may be negative: T2's `before`) */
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
  /** D15: the enum field a second machine moves (the main machine moves `state`) */
  field?: string;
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
  /** L9: answered once per Idempotency-Key */
  idempotent: boolean;
  ui: NonNullable<ProcedureSpec['ui']>;
  where: string;
}

/** A read's result, described as a pretend read-only entity so a view's field references are checked like any other. */
export interface ReadModel {
  name: string;
  public: boolean;
  roles: string[];
  input: Record<string, { type: 'int' | 'string' | 'date' | 'datetime' | 'boolean'; required: boolean }>;
  rows: EntityModel;
  /** The real entity a row's id names, when it has one: a choice of these rows can fill a reference to it. */
  identifies?: string;
  /** L16: a read the spec declares over an entity's rows (the dispatch capability's reads have none) */
  spec?: { where?: Predicate; orderBy: [string, 'asc' | 'desc'][]; limit: number; where_: string };
}

/** A duration: milliseconds, plus calendar months (`P1M`, `P1Y` = 12) that only a calendar can add; or a setting's. */
export type DurationRef = { ms: number; months?: number } | { setting: string };

export interface SettingModel {
  name: string;
  type: 'int' | 'money' | 'string' | 'boolean' | 'duration';
  value: number | string | boolean;
  label?: string;
  env?: string;
  public: boolean;
  /** L8: the roles that may change it while the app runs */
  editable?: string[];
  hint?: string;
}

export interface RoleModel {
  name: string;
  label: string;
  staff: boolean;
  chassis: boolean;
}

/** U1–U9, A9: the account lifecycle, as the runtime reads it. */
export interface AuthModel {
  reset: boolean;
  verify: string[];
  invite: { by: string[]; roles: string[] };
  twoFactor: { offered: boolean; require: string[] };
  magicLink: boolean;
  deleteAccount: boolean;
  admin: string[];
  /** roles with no profile record of their own: an admin may give them, and invite people to them */
  plainRoles: string[];
}

/** A1: workspaces, as the runtime reads them. */
export interface TenancyModel {
  entity: string;
  nameField: string;
  roles: { name: string; label: string; description?: string }[];
  manage: string[];
  create: string[];
  plans?: { field: string; limits: Record<string, { seats?: number; priceCents?: number }>; billingDay?: number };
  customRoles: boolean;
  signUp: boolean;
  tenantEntities: string[];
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
  /** T1: what the app runs by itself on a timetable */
  schedules: ScheduleModel[];
  /** P2: background jobs over many rows */
  jobs: Map<string, JobModel>;
  /** P1: email templates (`backend.emails`) */
  emails: Map<string, { subject: string; body: string; cta?: { label: string; url: string } }>;
  /** U1–U9, A9: the account lifecycle (`backend.auth`), roles expanded */
  auth?: AuthModel;
  /** A1: workspaces (`backend.tenancy`) */
  tenancy?: TenancyModel;
  /** P11: named reports (`backend.reports`), roles expanded. */
  reports: Map<string, { name: string; entity: string; by?: string; measures: string[]; period?: string; where?: Predicate; roles: string[]; label: string; where_: string }>;
  frontend: FrontendSpec;
  manifest: ManifestSpec;
  seed: { users?: z.infer<typeof SeedUsersSchema>; catalog?: Record<string, unknown>; scenarios?: z.infer<typeof SeedScenariosSchema> };
  specDir: string;
  manifestFile: string;
  /**
   * What the manifest said when the app was generated: a hash of the file as parsed and written again as JSON (not of
   * its bytes, and not of this model). The app carries it as `data-studio-rev`; Studio computes the same from the
   * same file to know when a note was written on an older version.
   */
  revision: string;
  /** User back-references added to auth.prisma (identity pins). */
  userInverses: InverseModel[];
}

/** T1: a timetable, as the minutes, hours, days of the month, months and weekdays (1 Monday … 7 Sunday) it runs on. */
export interface EveryModel {
  minute: number[];
  hour: number[];
  dom: number[] | '*';
  month: number[] | '*';
  dow: number[] | '*';
  /** what it was written as */
  text: string;
}

export interface ScheduleModel {
  name: string;
  every: EveryModel;
  steps: Step[];
  where: string;
}

export interface JobModel {
  name: string;
  label: string;
  input: Record<string, InputField>;
  each: { entity: string; where?: Predicate };
  as: string;
  do: Step[];
  batch: number;
  roles: string[];
  where: string;
}

const DOW: Record<string, number> = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 7 };
const range = (a: number, b: number, step = 1) => Array.from({ length: Math.floor((b - a) / step) + 1 }, (_, i) => a + i * step);

/** "day at 09:00", "hour at :15", "week on mon,thu at 08:30", "month on 1 at 06:00", "15 minutes", "weekday at 07:00", or cron. */
export function parseEvery(raw: string): EveryModel | string {
  const s = raw.trim().toLowerCase();
  const all = { minute: [0], hour: range(0, 23), dom: '*' as const, month: '*' as const, dow: '*' as const, text: raw };
  const at = (t: string | undefined): [number, number] | string => {
    if (!t) return [0, 0];
    const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
    if (!m || +m[1] > 23 || +m[2] > 59) return `"${t}" is not a time (HH:MM)`;
    return [+m[1], +m[2]];
  };
  let m = /^(\d+) minutes?$/.exec(s);
  if (m) {
    const n = +m[1];
    if (n < 1 || 60 % n !== 0) return 'every N minutes takes a number that divides an hour (1, 2, 5, 10, 15, 20, 30)';
    return { ...all, minute: range(0, 59, n) };
  }
  m = /^hour(?: at :(\d{2}))?$/.exec(s);
  if (m) return { ...all, minute: [m[1] ? Math.min(59, +m[1]) : 0] };
  m = /^(day|weekday|weekend) at (.+)$/.exec(s);
  if (m) {
    const t = at(m[2]);
    if (typeof t === 'string') return t;
    return { ...all, minute: [t[1]], hour: [t[0]], dow: m[1] === 'day' ? '*' : m[1] === 'weekday' ? [1, 2, 3, 4, 5] : [6, 7] };
  }
  m = /^week on ([a-z,]+)(?: at (.+))?$/.exec(s);
  if (m) {
    const days = m[1].split(',').map((x) => DOW[x.slice(0, 3)]);
    if (days.some((x) => !x)) return `"${m[1]}": weekdays are mon, tue, wed, thu, fri, sat, sun`;
    const t = at(m[2]);
    if (typeof t === 'string') return t;
    return { ...all, minute: [t[1]], hour: [t[0]], dow: [...new Set(days)].sort() };
  }
  m = /^month on (\d{1,2})(?: at (.+))?$/.exec(s);
  if (m) {
    const t = at(m[2]);
    if (typeof t === 'string') return t;
    if (+m[1] < 1 || +m[1] > 31) return 'a day of the month is 1 to 31';
    return { ...all, minute: [t[1]], hour: [t[0]], dom: [+m[1]] };
  }
  // five-part cron: minute hour day-of-month month weekday (0 or 7 is Sunday)
  const parts = s.split(/\s+/);
  if (parts.length === 5) {
    const field = (txt: string, lo: number, hi: number): number[] | '*' | string => {
      if (txt === '*') return '*';
      const out = new Set<number>();
      for (const piece of txt.split(',')) {
        const mm = /^(\*|\d+)(?:-(\d+))?(?:\/(\d+))?$/.exec(piece);
        if (!mm) return `"${piece}" is not a cron value`;
        const a = mm[1] === '*' ? lo : +mm[1];
        const b = mm[2] ? +mm[2] : mm[1] === '*' || mm[3] ? hi : a;
        if (a < lo || b > hi || a > b) return `"${piece}" is out of range ${lo}–${hi}`;
        for (const x of range(a, b, mm[3] ? +mm[3] : 1)) out.add(x);
      }
      return [...out].sort((x, y) => x - y);
    };
    const [mi, h, dom, mon, dow] = [field(parts[0], 0, 59), field(parts[1], 0, 23), field(parts[2], 1, 31), field(parts[3], 1, 12), field(parts[4], 0, 7)];
    for (const f of [mi, h, dom, mon, dow]) if (typeof f === 'string' && f !== '*') return f;
    const dows = dow === '*' ? '*' : [...new Set((dow as number[]).map((x) => (x === 0 ? 7 : x)))].sort();
    return { minute: mi === '*' ? range(0, 59) : (mi as number[]), hour: h === '*' ? range(0, 23) : (h as number[]), dom: dom as number[] | '*', month: mon as number[] | '*', dow: dows as number[] | '*', text: raw };
  }
  return `"${raw}" is not a timetable: "day at 09:00", "hour", "week on mon at 08:30", "month on 1 at 06:00", "15 minutes" or a cron line`;
}

export const CHASSIS_ROLES = ['ADMIN', 'USER'];

/**
 * A field the server fills in when a write leaves it out: a value it keeps (computed, a rollup), a default it works
 * out (`$actor`, `now+P3D`, a setting), a slug or a code it makes, a list (empty), a many-to-many list (none). A
 * create never has to send one, whatever its `?`.
 */
export const serverMade = (f: FieldModel): boolean => !!f.tenantKey || !!f.derived || !!f.dynamicDefault || f.type === 'list' || f.kind === 'slug' || f.kind === 'code' || (f.type === 'relation' && !!f.many);
export const RESERVED_MODELS = ['User', 'RefreshToken', 'Notification', 'AppSequence', 'WorkflowEvent', 'Role', 'Option', 'AppAttachment', 'ChatConversation', 'ChatMember', 'ChatMessage', 'ChatReaction'];
export const RESERVED_FIELDS = ['id', 'state', 'createdAt', 'updatedAt', 'createdById', 'updatedById', 'treePath', 'treeDepth', 'searchText', 'trashedAt', 'trashedById'];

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
  // a third-party integration asked for: say what to use instead, and drop the schema's complaints about it
  const asked = integrationsAsked(value);
  for (const a of asked) d.error(`${where}${a.pointer}`, refusal(a.integration));
  const noise = (key: string) => asked.some((a) => a.whole && (key === a.whole || key.startsWith(`${a.whole}/`)));
  // Union errors are noisy — keep the deepest issue per path.
  const seen = new Set<string>();
  for (const issue of r.error.issues.flatMap((i) => unwrapUnion(i))) {
    const key = pointer(issue.path);
    if (seen.has(key) || noise(key)) continue;
    let message = issue.message;
    if (issue.keys) {
      const rest = issue.keys.filter((k) => !asked.some((a) => a.pointer === `${key}/${k}`));
      if (!rest.length) continue;
      if (rest.length < issue.keys.length) message = `Unrecognized key${rest.length > 1 ? 's' : ''}: ${rest.map((k) => `"${k}"`).join(', ')}`;
    }
    seen.add(key);
    d.error(`${where}${key}`, message);
  }
  return undefined;
}

/**
 * A value that fits no option of a union comes back as one "Invalid input" at the union, with each
 * option's own issues inside. Report the issues of the option that got furthest instead; an option
 * that rejected the value's basic type at its root (the `string` of `string | node`) never matched it.
 */
function unwrapUnion(issue: z.core.$ZodIssue, base: readonly PropertyKey[] = []): { path: PropertyKey[]; message: string; keys?: string[] }[] {
  const path = [...base, ...issue.path];
  if (issue.code === 'unrecognized_keys') return [{ path, message: issue.message, keys: issue.keys }];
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
  // taken here, before `designFrom` borrows another app's look into the parsed manifest
  const revision = manifestRaw === undefined ? '' : createHash('sha1').update(JSON.stringify(manifestRaw)).digest('hex').slice(0, 12);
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
      // a step with `each` runs once per item: an item's `at`, `as`, `on` and `save` set the step's own (S18), the rest
      // of its values go over the step's `with`. Every reader sees plain steps.
      const STEP_KEYS = ['at', 'as', 'on', 'save'] as const;
      for (const [si, sc] of (seed.scenarios?.scenarios ?? []).entries()) {
        sc.steps = sc.steps.flatMap((s, i) => {
          if (!s.each) return [s];
          if (s.save) d.error(`seed/scenarios.json#/scenarios/${si}/steps/${i}/save`, 'a step with `each` runs several times: give each item its own `save` instead');
          const { each, ...one } = s;
          return each.map((item) => {
            const own = Object.fromEntries(STEP_KEYS.filter((k) => typeof item[k] === 'string').map((k) => [k, item[k]]));
            const values = Object.fromEntries(Object.entries(item).filter(([k]) => !(STEP_KEYS as readonly string[]).includes(k)));
            return { ...one, ...own, with: { ...(one.with ?? {}), ...values } };
          });
        });
      }
    }
  }

  if (!manifest || !d.ok) return { diagnostics: d };
  if (manifest.app.name !== app) {
    d.error(`${rel(manifestFile)}#/app/name`, `app.name "${manifest.app.name}" must equal the spec folder name "${app}"`);
  }
  // a zone the runtime can't use breaks every date the app computes, the demo data first (a quoted '"America/Denver"' is cleaned by cleanZone)
  if (manifest.app.timezone) {
    try { new Intl.DateTimeFormat('en-CA', { timeZone: cleanZone(manifest.app.timezone) }); }
    catch { d.error(`${rel(manifestFile)}#/app/timezone`, `"${manifest.app.timezone}" is not a time zone: use an IANA name such as "Europe/London" or "America/Denver"`); }
  }
  const model = normalize(manifest, workflowFiles, seed, specDir, rel(manifestFile), revision, d);
  return { model, diagnostics: d };
}

// ── normalization ─────────────────────────────────────────────────────────────

/**
 * Every shorthand type: how it is stored, and what it means. `decimal(12,4)`, `code(6)` and `slug<-title` take
 * arguments; `string[]`, `int[]`, `file[]` and `image[]` are lists.
 */
export const SHORTHAND_TYPES: Record<string, { type: FieldType; kind?: FieldKind }> = {
  string: { type: 'string' },
  text: { type: 'text' },
  int: { type: 'int' },
  money: { type: 'money' },
  boolean: { type: 'boolean' },
  date: { type: 'date' },
  datetime: { type: 'datetime' },
  decimal: { type: 'decimal' },
  json: { type: 'json' },
  email: { type: 'string', kind: 'email' },
  url: { type: 'string', kind: 'url' },
  phone: { type: 'string', kind: 'phone' },
  color: { type: 'string', kind: 'color' },
  slug: { type: 'string', kind: 'slug' },
  code: { type: 'string', kind: 'code' },
  time: { type: 'string', kind: 'time' },
  duration: { type: 'int', kind: 'duration' },
  percent: { type: 'decimal', kind: 'percent' },
  markdown: { type: 'text', kind: 'markdown' },
  richtext: { type: 'text', kind: 'richtext' },
  address: { type: 'json', kind: 'address' },
  /** T3: how a thing repeats (an RRULE subset: every n days, weeks on some weekdays, months, years; an end; days to skip) */
  recurrence: { type: 'json', kind: 'recurrence' },
  geo: { type: 'geo' },
  file: { type: 'file' },
  image: { type: 'file', kind: 'image' },
  signature: { type: 'file', kind: 'signature' },
  /** a film or clip, a recording or track, a PDF document: files a player or viewer shows in the page */
  video: { type: 'file', kind: 'video' },
  audio: { type: 'file', kind: 'audio' },
  pdf: { type: 'file', kind: 'pdf' },
  /** program source, a formula, a template or a query: edited with highlighting (the element says the language) */
  source: { type: 'text', kind: 'source' },
  /** a zone on the map: a closed outline of points (`[[lat, lng], …]`), drawn on the map */
  area: { type: 'json', kind: 'area' },
  /** a form someone built (its questions, kinds and choices), filled in with formRenderer */
  form: { type: 'json', kind: 'form' },
  secret: { type: 'secret' },
};
/** The types a list may hold (`string[]` …). */
const LIST_OF = new Set(['string', 'int', 'file', 'image', 'video', 'audio', 'pdf']);

/** The shorthand's form (the types themselves are checked by `parseShorthand`): `type[(args)][<-source][[]][!unique][?][=default]`. */
export const SHORTHAND_RE = new RegExp(
  `^(${Object.keys(SHORTHAND_TYPES).join('|')})(?:\\((\\d+)(?:,\\s*(\\d+))?\\))?(?:<-([a-z][A-Za-z0-9]*))?(\\[\\])?(!unique)?(\\?)?(?:=(.*))?$`,
);
export const SHORTHAND_HELP = `<${Object.keys(SHORTHAND_TYPES).join('|')}>[(digits)][[]][!unique][?][=default]`;

/** `now`, `now+P3D`, `today-P1D`: the base and the offset in milliseconds; undefined when it isn't one. */
function relativeDefault(def: string): { base: 'now' | 'today'; offsetMs: number } | undefined {
  const m = /^(now|today)(?:([+-])(P.+))?$/.exec(def);
  if (!m) return undefined;
  if (!m[3]) return { base: m[1] as 'now' | 'today', offsetMs: 0 };
  const ms = parseDuration(m[3]);
  return ms === undefined ? undefined : { base: m[1] as 'now' | 'today', offsetMs: (m[2] === '-' ? -1 : 1) * ms };
}

function parseShorthand(name: string, raw: string, d: Diagnostics, where: string): FieldModel | undefined {
  const m = SHORTHAND_RE.exec(raw.trim());
  if (!m) {
    d.error(where, `"${raw}" is not a field shorthand: ${SHORTHAND_HELP}`);
    return undefined;
  }
  const [, short, a1, a2, source, listMark, uniqueMark, optionalMark, def] = m;
  const base = SHORTHAND_TYPES[short];
  const field: FieldModel = { name, type: base.type, optional: !!optionalMark, unique: !!uniqueMark, system: false, ...(base.kind ? { kind: base.kind } : {}) };
  // arguments: decimal(precision, scale), code(length); nothing else takes any
  if (a1 !== undefined) {
    if (short === 'decimal') {
      field.precision = Number(a1);
      field.scale = a2 === undefined ? 2 : Number(a2);
      if (field.precision < 1 || field.precision > 30 || field.scale > field.precision || field.scale > 10) d.error(where, `decimal(${a1}${a2 ? `,${a2}` : ''}): up to 30 digits in all, at most 10 after the point`);
    } else if (short === 'code' && a2 === undefined) {
      field.length = Number(a1);
      if (field.length < 4 || field.length > 32) d.error(where, `code(${a1}): a code has 4 to 32 characters`);
    } else d.error(where, `"${short}" takes no arguments`);
  }
  if (short === 'decimal' && a1 === undefined) {
    field.precision = 12;
    field.scale = 2;
  }
  if (short === 'percent') {
    field.precision = 7;
    field.scale = 4;
  }
  if (short === 'code' && !field.length) field.length = 8;
  if (source !== undefined) {
    if (short !== 'slug') d.error(where, `"<-${source}" only goes with slug (slug<-title)`);
    else field.from = source;
  }
  if (listMark) {
    if (!LIST_OF.has(short)) d.error(where, `a list holds string, int, file, image, video, audio or pdf values ("${short}[]" isn't one; a list of choices is { "values": [...], "many": true })`);
    else {
      field.of = SHORTHAND_TYPES[short]?.type === 'file' ? 'file' : (short as 'string' | 'int');
      field.type = 'list';
    }
    if (uniqueMark) d.error(where, 'a list can\'t be unique');
  }
  // a day can be unique (one diary entry, one register per date); money, decimals, text bodies and files can't
  if (uniqueMark && !['string', 'int', 'date', 'datetime'].includes(field.type)) d.error(where, `a ${short} field can't be unique`);
  if (uniqueMark && (field.kind === 'time' || field.kind === 'duration')) d.error(where, `a ${short} field can't be unique`);
  if (def !== undefined) {
    if (def.startsWith('$settings.')) {
      // D14: the value an admin set (applied on create when none is sent)
      if (['json', 'list', 'file', 'geo', 'secret'].includes(field.type)) d.error(where, `a ${short} field has no default`);
      field.dynamicDefault = { setting: def.slice('$settings.'.length) };
      return field;
    }
    const t = field.type;
    if (t === 'int' || t === 'money') {
      if (!/^-?\d+$/.test(def)) d.error(where, `default "${def}" is not an integer`);
      field.default = Number(def);
    } else if (t === 'decimal') {
      if (!/^-?\d+(\.\d+)?$/.test(def)) d.error(where, `default "${def}" is not a number`);
      field.default = Number(def);
    } else if (t === 'boolean') {
      if (def !== 'true' && def !== 'false') d.error(where, `default "${def}" must be true or false`);
      field.default = def === 'true';
    } else if (t === 'date' || t === 'datetime') {
      const rel = relativeDefault(def);
      if (!rel) d.error(where, `a ${t} default is "now", "today", or one shifted by an ISO duration ("now+P3D", "today-P1D")`);
      else if (def === 'now') field.default = 'now';
      // a moment relative to the create: the server works it out (the database can't)
      else field.dynamicDefault = { base: rel.base, offsetMs: rel.offsetMs };
    } else if (['json', 'list', 'file', 'geo', 'secret'].includes(t)) {
      d.error(where, `a ${short} field has no default`);
    } else if (field.kind === 'time' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(def)) {
      d.error(where, `default "${def}" is not a time of day (HH:MM)`);
    } else if (field.kind === 'color' && !/^#[0-9a-fA-F]{6}$/.test(def)) {
      d.error(where, `default "${def}" is not a colour (#rrggbb)`);
    } else if (field.kind === 'slug' || field.kind === 'code') {
      d.error(where, `a ${short} is made by the server; it has no default`);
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

/**
 * An ISO-8601 duration: `PT30M`, `P2D`, `P1W`, and (T6) `P1M`, `P1Y` — months and years are calendar ones (the 31st
 * plus a month is the end of the next month), so they come back apart from the fixed milliseconds.
 */
export function parseIsoParts(raw: string): { ms: number; months: number } | undefined {
  const m = /^(-)?P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(raw);
  if (!m || raw === 'P' || raw === 'PT' || raw === '-P' || raw.endsWith('T')) return undefined;
  const [, neg, yy, mo, ww, dd, hh, mm, ss] = m;
  const ms = (((+(ww ?? 0) * 7 + +(dd ?? 0)) * 24 + +(hh ?? 0)) * 60 + +(mm ?? 0)) * 60_000 + +(ss ?? 0) * 1000;
  const months = +(yy ?? 0) * 12 + +(mo ?? 0);
  return neg ? { ms: -ms, months: -months } : { ms, months };
}

/** A duration in milliseconds (a calendar month counted as 30 days: for comparing and checking, never for adding). */
export function parseDuration(raw: string): number | undefined {
  const p = parseIsoParts(raw);
  return p ? p.ms + p.months * 30 * 86_400_000 : undefined;
}

export function durationRef(raw: string, settings: Map<string, SettingModel>, d: Diagnostics, where: string): DurationRef | undefined {
  if (raw.startsWith('$settings.')) {
    const key = raw.slice('$settings.'.length);
    const s = settings.get(key);
    if (!s) d.error(where, `unknown setting "${key}"`);
    else if (s.type !== 'duration') d.error(where, `setting "${key}" is ${s.type}, expected a duration`);
    return { setting: key };
  }
  const p = parseIsoParts(raw);
  if (!p) {
    d.error(where, `"${raw}" is not an ISO-8601 duration like PT30M, P30D, P1W or P1M`);
    return undefined;
  }
  return p.months ? { ms: p.ms, months: p.months } : { ms: p.ms };
}

function normalize(
  manifest: ManifestSpec,
  workflowFiles: { file: string; spec: WorkflowFile }[],
  seed: AppModel['seed'],
  specDir: string,
  manifestFile: string,
  revision: string,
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
  // A1: workspace roles are roles too (in access rules), but people hold them per workspace: never in the account's Role
  const memberRoles = be.tenancy?.roles ?? [];
  for (const [i, r] of memberRoles.entries()) {
    if (role.has(r.name) || r.name === 'SYSTEM') d.error(`${M}#/backend/tenancy/roles/${i}`, `${r.name} is already an account role: a workspace role needs its own name (OWNER, MEMBER …)`);
    role.add(r.name);
  }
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
    settings.set(name, { name, type: t, value: v, label: s.label, env: s.env, public: !!s.public, ...(s.editable ? { editable: roleList(s.editable, `${where}/editable`) } : {}), ...(s.hint ? { hint: s.hint } : {}) });
  }

  // A1: every entity's rows belong to a workspace (unless `tenant: false`): a relation the server fills in
  const tenantRoot = be.tenancy?.entity;
  if (tenantRoot) {
    if (!be.entities.some((e) => e.model === tenantRoot)) d.error(`${M}#/backend/tenancy/entity`, `no entity "${tenantRoot}"${suggest(tenantRoot, be.entities.map((e) => e.model))}`);
    for (const [i, e] of be.entities.entries()) {
      if (e.model === tenantRoot || e.tenant === false) continue;
      const declared = Object.entries(e.fields).find(([, f]) => typeof f === 'object' && 'relation' in f && f.relation === tenantRoot && !f.many);
      if (declared && declared[0] !== 'workspace') {
        d.error(`${M}#/backend/entities/${i}/fields/${declared[0]}`, `the relation to ${tenantRoot} is the row's workspace: name it "workspace" (or leave it out; the compiler adds it)`);
        continue;
      }
      if (!declared) e.fields = { workspace: { relation: tenantRoot, onDelete: 'Cascade' }, ...e.fields };
      e.system = [...new Set([...(e.system ?? []), 'workspace'])];
    }
  }

  // entities
  const entities: EntityModel[] = [];
  /** computed fields with no declared type: typed from their expression after the relations are read */
  const untyped: { entity: string; field: FieldModel }[] = [];
  for (const [i, spec] of be.entities.entries()) {
    const where = `${M}#/backend/entities/${i}`;
    if (RESERVED_MODELS.includes(spec.model) || /^App[A-Z]/.test(spec.model)) d.error(where, `model name "${spec.model}" is reserved${/^App[A-Z]/.test(spec.model) ? ' (App… names are the platform\'s own tables)' : ''}`);
    const fields: FieldModel[] = [];
    for (const [name, def] of Object.entries(spec.fields)) {
      const fw = `${where}/fields/${name}`;
      // P5: the trash's own columns are taken only where the entity keeps a trash (an app may have its own `trashedAt`)
      const trashCol = name === 'trashedAt' || name === 'trashedById';
      if (trashCol ? !!spec.trash : RESERVED_FIELDS.includes(name)) {
        d.error(fw, trashCol ? `"${name}" is kept by the entity's \`trash\`: leave this field out (the trash records when and who)` : `field name "${name}" is reserved (generated automatically)`);
        continue;
      }
      // A4: who may see and set it (any field form may say)
      const access = (f: FieldModel, a: { see?: string; edit?: string }) => {
        if (a.see) f.see = roleList(a.see, `${fw}/see`);
        if (a.edit) f.edit = roleList(a.edit, `${fw}/edit`);
        if (f.see && f.edit) for (const r of f.edit) if (!f.see.includes(r)) d.error(`${fw}/edit`, `${r} may set ${name} but not see it: add it to "see" too`);
        return f;
      };
      if (typeof def === 'string') {
        const f = parseShorthand(name, def, d, fw);
        if (f) fields.push(f);
      } else if ('type' in def && !('computed' in def)) {
        const f = parseShorthand(name, def.type, d, `${fw}/type`);
        if (f) fields.push(access(f, def));
      } else if ('values' in def) {
        if (def.default && !def.values.includes(def.default!)) d.error(fw, `default "${def.default}" is not one of the values`);
        if (def.many) {
          // D3: several of the values at once, kept as a list
          fields.push(access({ name, type: 'list', of: 'enum', optional: true, unique: false, values: def.values, ...(def.default ? { default: def.default } : {}), system: false }, def));
        } else
          fields.push(
            access(
              {
                name,
                type: 'enum',
                optional: !!def.optional,
                unique: false,
                values: def.values,
                enumName: `${spec.model}${upperFirst(name)}`,
                default: def.default,
                system: false,
              },
              def,
            ),
          );
      } else if ('relation' in def) {
        if (def.many) {
          // D11: many-to-many: a list of the other entity's rows, kept in a join table (no key on either row)
          if (def.onDelete) d.error(`${fw}/onDelete`, 'a many-to-many relation has no key to delete through: leave onDelete out');
          if (def.unique || def.tree || def.default) d.error(fw, 'a many-to-many relation takes no unique, tree or default');
          if (def.relation === 'User') d.error(`${fw}/relation`, 'a many-to-many relation to User isn\'t supported: point it at a profile entity (Member, Staff …)');
          fields.push(access({ name, type: 'relation', many: true, optional: true, unique: false, target: def.relation, fk: name, inverse: def.inverse, external: false, system: false, ...(def.fromText ? { fromText: def.fromText } : {}) }, def));
        } else {
          if (!def.onDelete) d.error(`${fw}/onDelete`, 'a relation says what happens when the row it points at is deleted: onDelete Cascade, Restrict, SetNull or NoAction');
          if (def.fromText) d.error(`${fw}/fromText`, 'fromText fills a many-to-many relation ("many": true)');
          const optional = !!def.optional || def.onDelete === 'SetNull' || !!def.tree;
          if (def.tree && def.relation !== spec.model) d.error(`${fw}/tree`, `a tree relation points at the entity itself (${spec.model})`);
          if (def.default === '$actor' && def.optional === undefined && def.relation !== 'User') {
            /* a principal entity: checked once the scopes are read */
          }
          fields.push(
            access(
              {
                name,
                type: 'relation',
                optional,
                unique: !!def.unique,
                target: def.relation,
                fk: `${name}Id`,
                onDelete: def.onDelete ?? 'Restrict',
                inverse: def.inverse,
                external: def.relation === 'User',
                system: false,
                ...(def.tree ? { tree: true } : {}),
                ...(def.default === '$actor' ? { dynamicDefault: { actor: true as const } } : {}),
              },
              def,
            ),
          );
        }
      } else {
        // D13: a value the server keeps (never sent by a client)
        if ('computed' in def) {
          // plain arithmetic ("$row.subtotal + $row.deliveryFee") compiles as the operators it means (expr.ts infixExpr)
          const t = def.type ?? (typeof def.computed === 'string' && !def.computed.startsWith('$') && !def.computed.startsWith('(') ? 'string' : undefined);
          const cf: FieldModel = { name, type: t ?? 'int', optional: true, unique: false, system: true, derived: { kind: 'computed', expr: def.computed } };
          if (t === 'decimal') Object.assign(cf, { precision: 14, scale: 4 });
          fields.push(access(cf, def));
          // an expression's type is read off the expression once every entity is known (inferComputedTypes)
          if (!t) untyped.push({ entity: spec.model, field: cf });
        } else {
          const agg = (['count', 'sum', 'min', 'max', 'avg'] as const).find((k) => k in def)!;
          const path = String((def as Record<string, unknown>)[agg]);
          const [inverse, field] = path.split('.');
          if (agg === 'count' && field) d.error(`${fw}/count`, `count takes the child list alone ("${inverse}"), not a field`);
          if (agg !== 'count' && !field) d.error(`${fw}/${agg}`, `${agg} takes the child list and its field: "${inverse}.amountCents"`);
          // the type follows the child field once the relations are read; a count is a whole number
          fields.push(access({ name, type: 'int', optional: agg !== 'count' && agg !== 'sum', unique: false, system: true, derived: { kind: 'rollup', agg, inverse, child: '', fk: '', ...(field ? { field } : {}), ...('where' in def && def.where ? { where: def.where as Predicate } : {}) } }, def));
        }
      }
    }
    // a hand-kept order: the field is the compiler's to add when the spec only says `rank: true` (or names one it lacks)
    const rankName = spec.ui?.rank === true ? 'rank' : spec.ui?.rank;
    if (rankName) {
      const have = fields.find((f) => f.name === rankName);
      if (!have) fields.push({ name: rankName, type: 'string', optional: true, unique: false, system: true });
      else if (have.type !== 'string' || !have.optional) d.error(`${where}/ui/rank`, `"${rankName}" keeps an order: it must be an optional string field ("string?"), or leave it out and the compiler adds it`);
    }
    // a slug and a code name a record in links and join screens: one per record, made by the server when not sent
    for (const f of fields) if (f.kind === 'slug' || f.kind === 'code') f.unique = true;
    const field = new Map(fields.map((f) => [f.name, f]));
    // the columns some types add beside their own: they must not clash with a declared field
    for (const f of fields) {
      const extra = f.type === 'geo' ? [`${f.name}Lat`, `${f.name}Lng`] : f.kind === 'markdown' ? [`${f.name}Html`] : [];
      for (const x of extra) if (field.has(x)) d.error(`${where}/fields/${x}`, `"${x}" is the column ${f.name} (${f.kind ?? f.type}) keeps beside it: name this field differently`);
      if (f.from) {
        const src = field.get(f.from);
        if (!src || (src.type !== 'string' && src.type !== 'text')) d.error(`${where}/fields/${f.name}`, `slug<-${f.from}: ${spec.model} has no text field "${f.from}" to make it from`);
      }
      if (f.fromText) {
        const src = field.get(f.fromText);
        if (!src || (src.type !== 'string' && src.type !== 'text')) d.error(`${where}/fields/${f.name}/fromText`, `${spec.model} has no text field "${f.fromText}" to read hashtags from`);
      }
    }
    const trees = fields.filter((f) => f.tree);
    if (trees.length > 1) d.error(`${where}/fields`, `${spec.model} has ${trees.length} tree relations; an entity is one tree`);
    for (const n of ['treePath', 'treeDepth', 'searchText']) if (field.has(n)) d.error(`${where}/fields/${n}`, `"${n}" is a column the compiler adds (trees and full-text search): name the field differently`);
    // A1: the row's workspace is the server's to fill in
    if (tenantRoot && spec.model !== tenantRoot && spec.tenant !== false && field.get('workspace')) field.get('workspace')!.tenantKey = true;
    const system = new Set(spec.system ?? []);
    if (rankName) system.add(rankName);
    // the server numbers a row on create (whatever a client sends): never a form field
    if (spec.numbering && field.has(spec.numbering.field)) system.add(spec.numbering.field);
    for (const s of system) {
      const f = field.get(s);
      if (!f) d.error(`${where}/system`, `unknown field "${s}"`);
      else f.system = true;
    }
    const stringFields = fields.filter((f) => f.type === 'string' && f.kind !== 'time' && f.kind !== 'color').map((f) => f.name);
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
      ...(tenantRoot ? { tenant: spec.model !== tenantRoot && spec.tenant !== false, tenantRoot: spec.model === tenantRoot } : {}),
      ...(spec.import ? { import: spec.import === true || !spec.import.key ? {} : { key: spec.import.key } } : {}),
      ...(spec.share ? { share: { people: !!spec.share.people, linkMs: spec.share.link ? (parseIsoParts(spec.share.link)?.ms ?? null) : null } } : {}),
      ...(spec.comments ? { comments: { roles: spec.comments === true || !spec.comments.roles ? [] : roleList(spec.comments.roles, `${where}/comments/roles`), editMs: spec.comments === true || !spec.comments.edit ? 15 * 60_000 : (parseIsoParts(spec.comments.edit)?.ms ?? 15 * 60_000) } } : {}),
      ...(spec.trash ? { trash: { keepMs: spec.trash === true ? null : (parseIsoParts(spec.trash)?.ms ?? 0) + (parseIsoParts(spec.trash)?.months ?? 0) * 30 * 86_400_000 } } : {}),
      audit: !!spec.audit,
      auditLog: spec.audit === 'log',
      version: !!spec.version,
      fields,
      field,
      inverses: [],
      label: label.length ? label : ['id'],
      system,
      numbering: spec.numbering
        ? { ...spec.numbering, start: spec.numbering.start ?? 1, seq: lowerFirst(spec.model) }
        : undefined,
      unique: spec.unique ?? [],
      indexes: spec.indexes ?? [],
      fulltext: spec.search?.fulltext ?? [],
      ...(trees[0] ? { tree: trees[0].name } : {}),
      api,
      ui: {
        // a table's columns by default: never a secret, and not the values a cell can't show (json, a point)
        list: spec.ui?.list ?? [...label, ...fields.filter((f) => !label.includes(f.name) && !['secret', 'json', 'geo'].includes(f.type)).map((f) => f.name)].slice(0, 6),
        form: spec.ui?.form ?? writable,
        search: spec.ui?.search ?? stringFields.slice(0, 3),
        dateField: spec.ui?.dateField,
        public: spec.ui?.public ?? [],
        publicKey: spec.ui?.publicKey ?? (field.get('slug')?.unique ? 'slug' : undefined),
        filters: spec.ui?.filters ?? {},
        rank: rankName,
      },
      publicWhere: spec.publicWhere,
      rows: new Map(Object.entries(spec.rows ?? {}).flatMap(([who, p]) => roleList(who, `${where}/rows/${who}`).map((r) => [r, p] as const))),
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
      hooks: {
        afterWrite: spec.hooks?.afterWrite ?? [],
        afterDelete: spec.hooks?.afterDelete ?? [],
        onCreate: spec.hooks?.onCreate ?? [],
        onUpdate: spec.hooks?.onUpdate ?? [],
        onDelete: spec.hooks?.onDelete ?? [],
        onChange: spec.hooks?.onChange ?? {},
      },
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
        ...(f.many ? { many: true } : {}),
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
      // a self-relation's back-list sits on the same entity: its default name ("tasks" on Task) is fine unless taken
      target.inverses.push(inv);
      if (f.onDelete === 'SetNull' && !f.optional) d.error(fw, 'onDelete SetNull requires an optional relation');
      // two many-to-many relations between the same pair need their own names for the join tables (Prisma names them)
      if (f.many && f.target === e.name && !f.inverse) d.error(`${fw}/inverse`, `a many-to-many relation of ${e.name} to itself needs an "inverse" name (the other direction: "followers" for "following")`);
    }
  }

  // D13: a rollup totals a child list: its child, its key, and the type of what it totals
  for (const e of entities) {
    for (const f of e.fields) {
      const r = f.derived;
      if (r?.kind !== 'rollup') continue;
      const fw = `${e.where}/fields/${f.name}`;
      const inv = e.inverses.find((i) => i.name === r.inverse);
      if (!inv || inv.unique) {
        d.error(`${fw}/${r.agg}`, `${e.name} has no child list "${r.inverse}"${suggest(r.inverse, e.inverses.filter((i) => !i.unique).map((i) => i.name))} (a relation to ${e.name} from another entity)`);
        continue;
      }
      if (inv.many) {
        d.error(`${fw}/${r.agg}`, `"${r.inverse}" is a many-to-many list; a rollup totals a one-to-many child list`);
        continue;
      }
      const child = entity.get(inv.source)!;
      r.child = child.name;
      r.fk = inv.fk;
      if (r.agg === 'count') {
        f.type = 'int';
        f.default = 0;
        continue;
      }
      const cf = child.field.get(r.field!);
      const numeric = !!cf && ['int', 'money', 'decimal'].includes(cf.type);
      const dated = !!cf && (cf.type === 'date' || cf.type === 'datetime');
      if (!cf || (r.agg === 'sum' || r.agg === 'avg' ? !numeric : !numeric && !dated)) {
        d.error(`${fw}/${r.agg}`, `${child.name}.${r.field} must be a ${r.agg === 'sum' || r.agg === 'avg' ? 'number (int, money, decimal)' : 'number or a date'}${cf ? '' : suggest(r.field ?? '', child.field.keys())}`);
        continue;
      }
      if (r.agg === 'avg') Object.assign(f, { type: 'decimal', precision: 14, scale: 4 });
      else {
        f.type = cf.type;
        if (cf.kind) f.kind = cf.kind;
        if (cf.type === 'decimal') Object.assign(f, { precision: Math.min(30, (cf.precision ?? 12) + 4), scale: cf.scale ?? 2 });
      }
      if (r.agg === 'sum') f.default = 0;
    }
  }

  // D14: `$actor` fills a relation to the signed-in account, or to their own profile row (a principal)
  for (const e of entities) {
    for (const f of e.fields) {
      if (!f.dynamicDefault?.actor) continue;
      if (f.external) continue;
      const principalOf = (be.scopes ?? []).some((s) => s.principal === f.target);
      if (!principalOf) d.error(`${e.where}/fields/${f.name}/default`, `"$actor" fills a relation to User, or to a profile entity a role signs in as (a scope's principal); ${f.target} is neither`);
    }
    // D16: indexes and full-text search name real fields
    for (const [i, cols] of e.indexes.entries()) {
      for (const c of cols) {
        const f = e.field.get(c);
        const sys = ['state', 'createdAt', 'updatedAt'].includes(c);
        if (!f && !sys) d.error(`${e.where}/indexes/${i}`, `${e.name} has no field "${c}"${suggest(c, e.field.keys())}`);
        else if (f && (['text', 'json', 'list', 'file', 'geo', 'secret'].includes(f.type) || f.many)) d.error(`${e.where}/indexes/${i}`, `${e.name}.${c} (${f.kind ?? f.type}) can't be indexed`);
      }
    }
    for (const c of e.fulltext) {
      const f = e.field.get(c);
      if (!f || (f.type !== 'string' && f.type !== 'text')) d.error(`${e.where}/search/fulltext`, `${e.name}.${c} must be a text field${f ? '' : suggest(c, e.field.keys())}`);
      else if (f.see) d.error(`${e.where}/search/fulltext`, `${e.name}.${c} is hidden from some roles ("see"), so it can't be searched by everyone`);
    }
    // D19: a series per year, or per parent record
    const per = e.numbering?.per;
    if (per && per !== 'year') {
      const f = e.field.get(per);
      if (!f || f.type !== 'relation' || f.many || f.optional) d.error(`${e.where}/numbering/per`, `numbering per "${per}": a required relation of ${e.name}, or "year"`);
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
        e.scopes.set(s.role, { role: s.role, principal: s.principal, via: '', fk: rel.fk!, through: { relation: ent.through, entity: parent.name }, ...(ent.reads ? { reads: ent.reads } : {}) });
        continue;
      }
      // A2: one relation to the principal, a path of relations that ends at it, or several (any of them)
      const vias = Array.isArray(ent.via) ? ent.via : [ent.via];
      const paths: NonNullable<ScopeBinding['paths']> = [];
      let bad = false;
      for (const [pi, path] of vias.entries()) {
        const pw = `${where}/entities/${ei}/via${Array.isArray(ent.via) ? `/${pi}` : ''}`;
        const segs = path.split('.');
        let cur: EntityModel = e;
        const rels: string[] = [];
        for (const [k, seg] of segs.entries()) {
          const f = cur.field.get(seg);
          const last = k === segs.length - 1;
          if (!f || f.type !== 'relation') {
            d.error(pw, `${cur.name}.${seg} must be a relation${last ? ` to ${s.principal}` : ''}`);
            bad = true;
            break;
          }
          if (last) {
            const ends = toAccount ? !!f.external : !f.external && f.target === s.principal;
            if (!ends) {
              d.error(pw, `"${path}" must end at ${s.principal} (${cur.name}.${seg} points at ${f.external ? 'User' : f.target})`);
              bad = true;
            } else paths.push({ rels, fk: f.fk!, direct: rels.length === 0 });
          } else {
            const next = f.external ? undefined : entity.get(f.target!);
            if (!next) {
              d.error(pw, `"${path}" can't pass through ${f.external ? 'User' : f.target}`);
              bad = true;
              break;
            }
            rels.push(seg);
            cur = next;
          }
        }
      }
      if (bad || !paths.length) continue;
      const simple = paths.length === 1 && paths[0].direct;
      e.scopes.set(s.role, { role: s.role, principal: s.principal, via: vias[0], fk: paths[0].direct ? paths[0].fk : '', ...(simple ? {} : { paths }), ...(ent.reads ? { reads: ent.reads } : {}) });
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
  const schedules: ScheduleModel[] = [];
  const jobs = new Map<string, JobModel>();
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
    idempotent: !!p.idempotent,
    ui: p.ui ?? {},
    where,
  });

  for (const { file, spec } of workflowFiles) {
    if (spec.kind === 'stateMachine') {
      const where = `${file}#`;
      const subject = entity.get(spec.subject);
      if (!subject) d.error(`${file}#/subject`, `unknown entity "${spec.subject}"`);
      else if (subject.workflow && !spec.field) d.error(`${file}#/subject`, `${spec.subject} already has workflow "${subject.workflow}": a second state machine moves an enum field of it instead ("field")`);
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
        // L11: "*" is every state the record can still leave (not a final one, and not where this goes)
        const from = t.from === '*' ? states.filter((s) => !final.includes(s) && s !== t.to) : Array.isArray(t.from) ? t.from : [t.from];
        for (const s of [...from, t.to]) if (!states.includes(s)) d.error(tw, `"${s}" is not a state of ${spec.name}`);
        if (t.from === '*' && !from.length) d.error(`${tw}/from`, `"*" leaves no state to start from (every other state is final)`);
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
                const tt = t.timeout!;
                // `at` a date field: then (or `after`/`before` it); `since` one: `after` it
                const raw = tt.after ?? tt.before ?? 'PT0S';
                const ref = durationRef(raw, settings, d, `${tw}/timeout/${tt.before ? 'before' : 'after'}`);
                if (!ref) return undefined;
                const after = tt.before && 'ms' in ref ? { ms: -ref.ms, ...(ref.months ? { months: -ref.months } : {}) } : ref;
                if (tt.before && 'setting' in ref) d.error(`${tw}/timeout/before`, '`before` takes a duration (a setting only goes in `after`)');
                return { after, since: (tt.since ?? tt.at)!, where: tt.where };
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
        ...(spec.field ? { field: spec.field } : {}),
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
      if (spec.field && subject) {
        // D15: a second machine moves one of the entity's enum fields: its states are the values, the server's to set
        const f = subject.field.get(spec.field);
        if (!f || f.type !== 'enum' || f.many) d.error(`${file}#/field`, `${subject.name}.${spec.field} must be an enum field (its values are this machine's states)`);
        else {
          for (const st of states) if (!f.values?.includes(st)) d.error(`${file}#/states`, `${st} is not a value of ${subject.name}.${spec.field} (${f.values?.join(', ')})`);
          if (f.default !== spec.initial) d.error(`${file}#/initial`, `${subject.name}.${spec.field} starts at its default: give it "default": "${spec.initial}"`);
          f.system = true;
          subject.system.add(spec.field);
          subject.machines = [...(subject.machines ?? []), wf.name];
        }
        const other = workflows.find((w) => w !== wf && w.subject === subject.name && w.transitions.some((t) => wf.transition.has(t.action)));
        if (other) d.error(`${file}#/transitions`, `an action of ${subject.name} is in ${other.name} too: action names are one list per entity`);
      } else if (subject && !subject.workflow) {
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
    } else if (spec.kind === 'schedule') {
      // T1
      addFragments(spec.fragments, file);
      const every = parseEvery(spec.every);
      if (typeof every === 'string') d.error(`${file}#/every`, every);
      else if (schedules.some((x) => x.name === spec.name)) d.error(`${file}#/name`, `a second schedule named "${spec.name}"`);
      else schedules.push({ name: spec.name, every, steps: spec.steps, where: file });
    } else if (spec.kind === 'job') {
      // P2
      if (jobs.has(spec.name)) d.error(`${file}#/name`, `a second job named "${spec.name}"`);
      if (!entity.has(spec.each.entity)) d.error(`${file}#/each/entity`, `unknown entity "${spec.each.entity}"${suggest(spec.each.entity, entity.keys())}`);
      jobs.set(spec.name, { name: spec.name, label: spec.label ?? humanize(spec.name), input: spec.input ?? {}, each: spec.each, as: spec.as ?? 'item', do: spec.do, batch: spec.batch ?? 100, roles: spec.roles ? roleList(spec.roles, `${file}#/roles`) : [], where: file });
    }
  }
  // schedules' and jobs' steps with their fragments filled in
  for (const sc of schedules) sc.steps = inline(sc.steps, `${sc.where}#/steps`);
  for (const j of jobs.values()) j.do = inline(j.do, `${j.where}#/do`);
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
    e.hooks.onCreate = inline(e.hooks.onCreate, `${e.where}/hooks/onCreate`);
    e.hooks.onUpdate = inline(e.hooks.onUpdate, `${e.where}/hooks/onUpdate`);
    e.hooks.onDelete = inline(e.hooks.onDelete, `${e.where}/hooks/onDelete`);
    for (const f of Object.keys(e.hooks.onChange)) e.hooks.onChange[f] = inline(e.hooks.onChange[f], `${e.where}/hooks/onChange/${f}`);
  }

  // L15: the child lists each entity writes with itself
  for (const e of entities) {
    const keys = e.spec.children ?? [];
    for (const [i, key] of keys.entries()) {
      const inv = e.inverses.find((x) => x.name === key);
      if (!inv || inv.unique) {
        d.error(`${e.where}/children/${i}`, `${e.name} has no list of children called "${key}"${suggest(key, e.inverses.filter((x) => !x.unique).map((x) => x.name))}`);
        continue;
      }
      const child = entity.get(inv.source);
      const rel = child?.field.get(inv.field);
      if (rel?.onDelete !== 'Cascade') d.warn(`${e.where}/children/${i}`, `${inv.source}.${inv.field} should be onDelete Cascade: its rows belong to the ${e.name}`);
      (e.children ??= []).push({ key, entity: inv.source, field: inv.field });
      // they are part of the record: its page reads them with it (unless the spec says which of their fields)
      if (child && !e.detailInclude[key]) e.detailInclude[key] = child.fields.filter((f) => f.name !== inv.field && f.type !== 'secret' && !(f.type === 'relation' && f.many)).map((f) => f.name);
    }
  }

  /** `backend.tenancy` (A1), checked against the workspace entity. */
  function tenancyModel(): TenancyModel | undefined {
    const t = be.tenancy;
    if (!t) return undefined;
    const W = `${M}#/backend/tenancy`;
    if (!be.auth) d.error(W, 'workspaces invite people by email and sign them in: turn on "auth" too (backend.auth: true)');
    const root = entity.get(t.entity);
    const names = t.roles.map((r) => r.name);
    const nameField = root ? (['name', 'title', 'label'].find((n) => root.field.get(n)?.type === 'string') ?? root.label[0]) : 'name';
    if (root && !root.field.get(nameField)) d.error(`${W}/entity`, `${t.entity} needs a name field (name, title or label)`);
    if (root?.spec.api?.create) d.warn(`${root.where}/api/create`, `workspaces are started through the platform (POST /workspaces, whoever starts one owns it); api.create is not used`);
    let plans: TenancyModel['plans'];
    if (t.plans) {
      const field = t.plans.field ?? 'plan';
      const f = root?.field.get(field);
      if (root && (!f || f.type !== 'enum')) d.error(`${W}/plans/field`, `${t.entity}.${field} must be an enum of the plans (${Object.keys(t.plans.limits).join(', ')})`);
      else for (const k of Object.keys(t.plans.limits)) if (f && !f.values?.includes(k)) d.error(`${W}/plans/limits/${k}`, `${t.entity}.${field} has no value ${k}`);
      plans = { field, limits: t.plans.limits, ...(t.plans.billingDay ? { billingDay: t.plans.billingDay } : {}) };
      // P23: the plan a workspace falls back to when it stops paying: one with no price
      if (Object.values(t.plans.limits).some((l) => l.priceCents) && !Object.values(t.plans.limits).some((l) => !l.priceCents)) d.error(`${W}/plans/limits`, 'with paid plans, one plan has no price (where a workspace starts, and goes back to when it stops paying)');
      if (f && Object.values(t.plans.limits).some((l) => l.priceCents) && !f.system) d.warn(`${root!.where}/fields/${field}`, `${t.entity}.${field} is changed by paying for a plan: list it in "system" so an edit can't change it for free`);
    }
    const memberOnly = (list: string[], at: string) => {
      for (const r of list) if (!names.includes(r)) d.error(at, `${r} is not a workspace role (${names.join(', ')})`);
      return list;
    };
    return {
      entity: t.entity,
      nameField,
      roles: t.roles,
      manage: t.manage ? memberOnly(roleList(t.manage, `${W}/manage`), `${W}/manage`) : names.slice(0, 2),
      create: t.create ? roleList(t.create, `${W}/create`) : roles.map((r) => r.name),
      ...(plans ? { plans } : {}),
      customRoles: !!t.customRoles,
      signUp: !!t.signUp,
      tenantEntities: entities.filter((e) => e.tenant).map((e) => e.name),
    };
  }

  /** `backend.auth`, with its defaults and roles expanded (U1–U9, A9). */
  function authModel(): AuthModel | undefined {
    const a = be.auth;
    if (!a) return undefined;
    const o = a === true ? {} : a;
    const W = `${M}#/backend/auth`;
    // a role with a profile record of its own (a scope's principal) is made by its sign-up, never by an admin
    const profiled = new Set((be.scopes ?? []).filter((s) => s.principal !== 'User').map((s) => s.role));
    const plainRoles = roles.map((r) => r.name).filter((r) => !profiled.has(r));
    const staff = roles.filter((r) => r.staff && !profiled.has(r.name)).map((r) => r.name);
    const invite = o.invite === false ? { by: [], roles: [] } : typeof o.invite === 'object' ? { by: roleList(o.invite.by, `${W}/invite/by`), roles: roleList(o.invite.roles, `${W}/invite/roles`) } : { by: o.invite ? roleList(o.invite, `${W}/invite`) : ['ADMIN'], roles: staff };
    for (const r of invite.roles) if (profiled.has(r)) d.error(`${W}/invite`, `${r} has a profile record of its own (${(be.scopes ?? []).find((s) => s.role === r)?.principal}): people join it through its sign-up, not an invitation`);
    const signUps = [...registrations.map((r) => r.role), ...(be.tenancy?.signUp ? ['USER'] : [])];
    // Nobody confirms their email at sign-up (a product decision, 2026-12-01): a person who signs up is saved and signed in at
    // once. A spec's `verify` is read and ignored, so an older spec still generates, without it.
    const verify: string[] = [];
    // Two-factor sign-in is switched off in every app (a product decision, 2026-12-01): a spec's `twoFactor` is read and
    // ignored, so an older spec that offers or requires it still generates, without it.
    return {
      reset: o.reset !== false,
      verify,
      invite,
      twoFactor: { offered: false, require: [] },
      magicLink: !!o.magicLink,
      deleteAccount: o.deleteAccount !== false,
      admin: o.admin ? roleList(o.admin, `${W}/admin`) : ['ADMIN'],
      plainRoles,
    };
  }

  const built: AppModel = {
    name: manifest.app.name,
    title: manifest.app.title,
    description: manifest.app.description,
    currency: manifest.app.currency,
    locale: manifest.app.locale ?? 'en-US',
    timezone: cleanZone(manifest.app.timezone),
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
    schedules,
    jobs,
    emails: new Map(Object.entries(be.emails ?? {})),
    auth: authModel(),
    tenancy: tenancyModel(),
    reports: new Map(
      Object.entries(be.reports ?? {}).map(([name, r]) => {
        const w = `${M}#/backend/reports/${name}`;
        const e = entity.get(r.entity);
        if (!e) d.error(`${w}/entity`, `unknown entity "${r.entity}"${suggest(r.entity, entity.keys())}`);
        const typeOf = (f: string) => (['createdAt', 'updatedAt'].includes(f) ? 'datetime' : f === 'state' && e?.workflow ? 'enum' : e?.field.get(f)?.type);
        if (e && r.by) {
          const [f, unit] = r.by.split(':');
          const t = typeOf(f);
          if (!t) d.error(`${w}/by`, `${e.name} has no field "${f}"${suggest(f, e.field.keys())}`);
          else if (unit && t !== 'date' && t !== 'datetime') d.error(`${w}/by`, `${e.name}.${f} is not a date, so it has no ${unit}s`);
          else if (!unit && ['text', 'json', 'list', 'file', 'geo', 'secret'].includes(t)) d.error(`${w}/by`, `rows can't be grouped by ${e.name}.${f} (${t})`);
        }
        for (const [i, m] of (r.measures ?? ['count']).entries()) {
          const [op, f] = m.split(':');
          if (!e || op === 'count') continue;
          const t = typeOf(f);
          const numeric = !!t && ['int', 'money', 'decimal'].includes(t);
          if (!t) d.error(`${w}/measures/${i}`, `${e.name} has no field "${f}"${suggest(f, e.field.keys())}`);
          else if (['sum', 'avg', 'median', 'p90'].includes(op) && !numeric) d.error(`${w}/measures/${i}`, `${op} needs a number field; ${e.name}.${f} is ${t}`);
        }
        const roles = r.roles ? roleList(r.roles, `${w}/roles`) : (e?.api.list ?? []);
        if (!roles.length) d.error(w, `nobody may read ${name}: give it "roles" (or let someone list ${r.entity})`);
        return [name, { name, entity: r.entity, by: r.by, measures: r.measures ?? ['count'], period: r.period, where: r.where, roles, label: r.label ?? humanize(name), where_: w }] as const;
      }),
    ),
    frontend: manifest.frontend,
    manifest,
    seed,
    specDir,
    manifestFile: M,
    revision,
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
  // L16: the reads the spec declares, beside the capabilities' own
  for (const [name, r] of Object.entries(be.reads ?? {})) {
    const w = `${M}#/backend/reads/${name}`;
    if (built.reads.has(name)) d.error(w, `a read named "${name}" already exists (the dispatch capability's)`);
    const e = entity.get(r.entity);
    if (!e) {
      d.error(`${w}/entity`, `unknown entity "${r.entity}"${suggest(r.entity, entity.keys())}`);
      continue;
    }
    const isPublic = r.roles === 'public';
    if (isPublic && !e.ui.public.length) d.error(`${w}/roles`, `a public read shows public fields, and ${e.name} has none (ui.public)`);
    const roles = isPublic ? [] : r.roles ? roleList(r.roles, `${w}/roles`) : e.api.list;
    if (!isPublic && !roles.length) d.error(w, `nobody may run ${name}: give it "roles" (or let someone list ${e.name})`);
    const orderBy: [string, 'asc' | 'desc'][] = typeof r.orderBy === 'string' ? [r.orderBy.split(':') as [string, 'asc' | 'desc']] : Object.entries(r.orderBy ?? {});
    for (const [f] of orderBy) if (!e.field.has(f) && !['createdAt', 'updatedAt', 'state'].includes(f)) d.error(`${w}/orderBy`, `${e.name} has no field "${f}"${suggest(f, e.field.keys())}`);
    built.reads.set(name, {
      name,
      public: isPublic,
      roles,
      input: Object.fromEntries(Object.entries(r.input ?? {}).map(([k, v]) => [k, { type: v.type, required: !!v.required }])),
      rows: e,
      identifies: e.name,
      spec: { where: r.where, orderBy: orderBy.length ? orderBy : [['createdAt', 'desc']], limit: r.limit ?? 50, where_: w },
    });
  }
  inferComputedTypes(built, untyped, d);
  checkTypedComputed(built, d);
  // S9: 64-bit money: every money field (rollups and computed money included) is kept in a BIGINT column
  if (manifest.app.money === 'int64') {
    for (const e of entities) for (const f of e.fields) if (f.type === 'money') f.big = true;
    // the capabilities do their own sums in 32-bit cents
    for (const [what, has] of [['checkout', !!checkout], ['stay', !!stay], ['dispatch', !!dispatch]] as const) {
      if (has) d.error(`${M}#/app/money`, `"int64" money is for apps that total with steps, rollups and reports; the ${what} capability keeps 32-bit cents`);
    }
  }
  inferListFilters(built);
  return built;
}

/**
 * A page's `filters` element and the lists under it agree on query params (`minPrice`, `maxPrice`, `minBeds`), but the
 * list API only reads the params its entity declares (`ui.filters`), the facets and its own. A range or counter the
 * spec forgot to declare used to move the count and leave the list alone. Here each such param a list source passes
 * (`"query": {"minPrice": "$query.minPrice"}`) becomes a declared filter when it names a number or date field:
 * the field a `filters` range section names, else `min…`/`max…`/`from…`/`to…` + a field of the entity.
 */
function inferListFilters(model: AppModel): void {
  const fe = model.frontend as { pages?: { id: string; view?: unknown }[]; views?: Record<string, unknown> } | undefined;
  if (!fe) return;
  const rangeField = new Map<string, string>(); // param → field, from filters range/counter sections
  const sources: { entity: string; query: Record<string, unknown> }[] = [];
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!n || typeof n !== 'object') return;
    const o = n as Record<string, unknown>;
    if (o.el === 'filters' && Array.isArray(o.sections)) {
      for (const sec of o.sections as Record<string, unknown>[]) {
        if (typeof sec.field !== 'string') continue;
        for (const k of ['min', 'max', 'param']) if (typeof sec[k] === 'string') rangeField.set(sec[k] as string, sec.field);
        if (Array.isArray(sec.params)) for (const pp of sec.params as Record<string, unknown>[]) if (typeof pp?.param === 'string') rangeField.set(pp.param, sec.field);
      }
    }
    for (const v of Object.values(o)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const src = v as Record<string, unknown>;
        if (typeof src.entity === 'string' && src.query && typeof src.query === 'object' && !Array.isArray(src.query)) sources.push({ entity: src.entity, query: src.query as Record<string, unknown> });
      }
    }
    Object.values(o).forEach(walk);
  };
  for (const p of fe.pages ?? []) walk(p.view);
  walk(fe.views);
  const RESERVED = new Set(['q', 'state', 'page', 'limit', 'sort', 'from', 'to', 'period', 'own', 'ids', 'exclude', 'compare', 'rangeBy', 'rangeEnd', 'before', 'cursor', 'near', 'within', 'nearBy', 'under', 'self']);
  const ORDERED = new Set(['int', 'money', 'decimal', 'date', 'datetime']);
  for (const { entity, query } of sources) {
    const e = model.entity.get(entity);
    if (!e) continue;
    for (const param of Object.keys(query)) {
      if (RESERVED.has(param) || e.ui.filters[param] || e.field.has(param) || e.fields.some((f) => f.fk === param)) continue;
      const m = /^(min|max|from|to|at[Ll]east|at[Mm]ost|over|under)([A-Z]\w*)$/.exec(param);
      if (!m) continue;
      const op: 'gte' | 'lte' = /^(min|from|atleast|over)$/i.test(m[1]) ? 'gte' : 'lte';
      const stem = m[2][0].toLowerCase() + m[2].slice(1);
      const named = rangeField.get(param);
      const field =
        (named && e.field.get(named)) ||
        e.field.get(stem) ||
        e.fields.find((f) => ORDERED.has(f.type) && (f.name.toLowerCase().startsWith(stem.toLowerCase()) || f.name.toLowerCase().includes(stem.toLowerCase())));
      if (!field || !ORDERED.has(field.type) || field.system && field.type !== 'date' && field.type !== 'datetime' && field.type !== 'int' && field.type !== 'money') continue;
      e.ui.filters[param] = { field: field.name, op };
    }
  }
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

/** The app's IANA zone without stray quotes ('"America/Denver"' → 'America/Denver'); unset → UTC. Validity is reported by app:check. */
export function cleanZone(v: string | undefined): string {
  return String(v ?? 'UTC').trim().replace(/^["'`\\]+|["'`\\]+$/g, '').trim() || 'UTC';
}
