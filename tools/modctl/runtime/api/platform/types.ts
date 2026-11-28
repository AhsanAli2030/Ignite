/**
 * Platform contract shared by the runtime kit and generated app code.
 *
 * Generated code (api/src/<app>/**) describes WHAT exists — entity metadata,
 * workflow/procedure definitions, compiled behaviour functions — and the
 * platform services in this folder decide HOW it runs (transactions, access,
 * scoping, state writes, history, triggers, timers).
 */
import type { Prisma } from '../prisma/client';
import type { ZodType } from 'zod';
import type { Runtime } from './runtime';

export type Tx = Prisma.TransactionClient;

/** Who is acting. HTTP callers are `AuthUser`s; machine actions use SYSTEM_ACTOR. */
export interface Actor {
  id: string;
  /** the role this request acts in: the account's own, or (A1) its role in the active workspace */
  role: string;
  system?: boolean;
  /** A1: the active workspace (tenant rows are read and written only there) */
  ws?: string;
  /** A1: the account's own role, when `role` is a workspace role */
  globalRole?: string;
  /** A11: abilities its workspace's custom role takes away ("Task:delete") */
  deny?: readonly string[];
}

export const SYSTEM_ACTOR: Actor = Object.freeze({ id: 'system', role: 'SYSTEM', system: true });

/** The context every compiled behaviour function receives. */
export interface StepCtx<Row = any, Input = any> {
  tx: Tx;
  rt: Runtime;
  actor: Actor;
  row: Row;
  input: Input;
  note: string | null;
  depth: number;
  /** "orderFulfillment.cancel:<id>" — recorded on triggered transitions. */
  cause: string;
  /** Set when this call was triggered by another workflow/procedure/timer. */
  via?: string;
  /** In a hook or an invariant: the row as it was before this write (null on create). `$old` in a spec. */
  old?: any;
  /** `Entity:id` of every row whose rules are running further up (the write gateway's re-entry guard). */
  chain?: ReadonlySet<string>;
}

export type Behaviour<Row = any, Input = any> = (ctx: StepCtx<Row, Input>) => Promise<void>;

// ── entities ──────────────────────────────────────────────────────────────────

export type FieldKind = 'string' | 'text' | 'int' | 'money' | 'boolean' | 'date' | 'datetime' | 'enum' | 'relation' | 'decimal' | 'json' | 'list' | 'file' | 'geo' | 'secret';

export interface FieldMeta {
  type: FieldKind;
  optional?: boolean;
  values?: readonly string[];
  target?: string;
  fk?: string;
  external?: boolean;
  /** what the value means: email, url, phone, color, slug, code, time, duration, percent, markdown, richtext, address, image, signature */
  kind?: string;
  /** list: what each item is */
  of?: 'string' | 'int' | 'enum' | 'file';
  /** relation: many-to-many (the API takes a list of ids and gives back the rows) */
  many?: boolean;
  /** decimal: places after the point */
  scale?: number;
  /** code: its length */
  length?: number;
  /** slug: the field it is made from */
  from?: string;
  /** a value the server keeps */
  derived?: 'computed' | 'rollup';
  /** D14: worked out on create when not sent */
  dynamicDefault?: { actor?: true; base?: 'now' | 'today'; offsetMs?: number; setting?: string };
  /** file: what may be uploaded to it, and how big */
  accept?: readonly string[];
  maxMb?: number;
}

/** D13: a parent's count or total over a child list. */
export interface RollupMeta {
  parent: string;
  /** the parent's field that keeps it */
  field: string;
  agg: 'count' | 'sum' | 'min' | 'max' | 'avg';
  child: string;
  /** the child's key to the parent */
  fk: string;
  childField?: string;
  /** which children count (a Prisma condition) */
  where?: Record<string, unknown>;
}

export interface RelationMeta {
  target: string;
  fk: string;
  /** Prisma select for the label columns of the related row. */
  select: Record<string, true>;
  label: readonly string[];
  /** the row goes when the one it points at does (onDelete Cascade): into the trash with it, too */
  cascade?: boolean;
}

export interface ScopeMeta {
  /** principal delegate (e.g. 'customer') and its FK to User */
  principal: string;
  userFk: string;
  /** FK on THIS entity pointing at the principal; 'id' when this IS the principal */
  fk: string;
  /** The row points straight at the signed-in account: there is no profile row to look up. */
  user?: boolean;
  /** Owned through this relation's row, which the same role owns: `fk` is that relation's. */
  through?: { relation: string; entity: string };
  /**
   * A2: owned when any of these relation paths ends at the principal. `rels` are the hops before the last, `fk` the last
   * hop's key on the entity they reach. Absent for the plain case (one relation, `fk`).
   */
  paths?: readonly { rels: readonly string[]; fk: string; direct: boolean }[];
  /** Every person of the role reads every row; ownership limits only changes, deletes and moves. */
  reads?: 'all';
}

export interface EntityMeta {
  name: string;
  /** A1: its rows belong to one workspace (`workspaceId`) */
  tenant?: boolean;
  /** A1: it is the workspace entity */
  tenantRoot?: boolean;
  /** P5: deleting moves a row to the trash (`trashedAt`); kept this long, or until emptied (null) */
  trash?: { keepMs: number | null };
  /** L15: child lists written with the record in one save */
  children?: readonly { key: string; entity: string; fk: string }[];
  /** L15: a child row as its parent's save sends it */
  nestedSchema?: ZodType;
  /** P14: brought in from spreadsheets (the imports feature) */
  import?: { key?: string };
  /** A5: shared with people, and/or by expiring links (the sharing feature) */
  share?: { people: boolean; linkMs: number | null };
  /** P6: comments on each record (the comments feature) */
  comments?: { roles?: readonly string[]; editMs: number };
  delegate: string;
  path: string;
  label: readonly string[];
  fields: Record<string, FieldMeta>;
  relations: Record<string, RelationMeta>;
  access: Record<'list' | 'detail' | 'create' | 'update' | 'delete' | 'options', readonly string[]>;
  scopes: Record<string, ScopeMeta>;
  workflow?: { name: string; initial: string; states: readonly string[] };
  search: readonly string[];
  sortable: readonly string[];
  /** list query params: enum and boolean fields, relation FKs, unique scalar fields (matched exactly) and list fields (holding any of the values) */
  facets: { enums: readonly string[]; booleans: readonly string[]; fks: readonly string[]; keys?: readonly string[]; lists?: readonly string[] };
  dateField?: string;
  numeric: readonly string[];
  audit: boolean;
  numbering?: { field: string; seq: string; prefix: string; pad: number; start: number; per?: string };
  createSchema?: ZodType;
  updateSchema?: ZodType;
  /** Columns the server owns (never taken from a client). */
  system: readonly string[];
  detailInclude: Record<string, unknown>;
  /** detail.include key → the child entity's name (for labelling). */
  includeEntities: Record<string, string>;
  public?: {
    key?: string;
    select: Record<string, unknown>;
    where: Record<string, unknown>;
    include: Record<string, unknown>;
    search: readonly string[];
    sortable: readonly string[];
    filters: { enums: readonly string[]; booleans: readonly string[]; fks: readonly string[] };
  };
  /** Declared list filters (`ui.filters`): query param → field, comparison and type; `public` ones apply to public reads too. */
  filters?: Record<string, { field: string; op: 'eq' | 'gte' | 'lte' | 'in'; type: string; public?: boolean }>;
  /** `edit`: checked only when someone edits the record directly (the CRUD update), never on a workflow's own writes. */
  invariants?: { create?: Behaviour; update?: Behaviour; delete?: Behaviour; edit?: Behaviour };
  /** The field that keeps a hand-made order (`ui.rank`). */
  rank?: string;
  /** A3: the rows a role may see at all (a Prisma condition per role); its equalities are filled in on create. */
  rows?: Record<string, Record<string, unknown>>;
  /** A4: per role, the fields (and relation keys) it never receives. */
  hidden?: Record<string, readonly string[]>;
  /** A4: per role, the fields it can't set (every hidden one too). */
  locked?: Record<string, readonly string[]>;
  /** Files on a record: what may be added, and by whom. */
  attachments?: { accept: readonly string[]; maxMb?: number; max: number; add: readonly string[]; remove: 'uploader' | readonly string[] };
  /**
   * What runs after a write (the write gateway). `onCreate`, `onUpdate`, `onChange.<field>` (only when that field
   * changed) and `onDelete` run whoever writes (workflow steps too). `afterWrite` / `afterDelete` keep their first
   * meaning: after someone creates, edits or deletes the record directly (CRUD).
   */
  hooks?: { afterWrite?: Behaviour; afterDelete?: Behaviour; onCreate?: Behaviour; onUpdate?: Behaviour; onDelete?: Behaviour; onChange?: Record<string, Behaviour> };
  /** Write-gateway plugins this entity uses (`audit` …), by name. */
  plugins?: readonly string[];
  /** L9: an edit must say which version it saw (`_ifUnchangedSince`); a stale one is refused with 409. */
  version?: boolean;
  /** The table's name in the database (the model's name). */
  table?: string;
  /** Rows carry values the server keeps after each write (slug, code, computed, tree path, markdown HTML, search text). */
  stamps?: boolean;
  /** D13: computed fields: field → its value worked out from the row. */
  computed?: Record<string, (ctx: StepCtx) => Promise<unknown>>;
  /** D13: rollups kept on this entity (as the parent). */
  rollups?: readonly RollupMeta[];
  /** D13: rollups this entity's rows count towards (as the child). */
  feeds?: readonly RollupMeta[];
  /** Children deleted with a row (onDelete Cascade): their entity and key, for the rollups they feed elsewhere. */
  cascades?: readonly { child: string; fk: string }[];
  /** D12: the relation that makes the rows a tree. */
  tree?: { field: string; fk: string };
  /** D16/P10: fields searched as words (through `searchText`). */
  fulltext?: readonly string[];
  /** D11: many-to-many lists, with what to read of each row. */
  many?: Record<string, { target: string; select: Record<string, true>; label: readonly string[] }>;
}

// ── workflows ─────────────────────────────────────────────────────────────────

export interface TransitionDef {
  action: string;
  label: string;
  from: readonly string[];
  to: string;
  roles: readonly string[];
  system: boolean;
  http: boolean;
  note: 'none' | 'optional' | 'required';
  noteMessage?: string;
  fields: readonly string[];
  fieldsSchema?: ZodType;
  input?: ZodType;
}

export interface TimeoutDef {
  action: string;
  from: readonly string[];
  since: string;
  /** fixed milliseconds after `since` (negative: before it) … */
  afterMs?: number;
  /** … and calendar months (T6: P1M, P1Y), added on the calendar */
  afterMonths?: number;
  setting?: string;
  where?: Record<string, unknown>;
}

export interface WorkflowDef {
  name: string;
  entity: string;
  /** D15: a second state machine on the entity moves this enum field (the first moves `state`) */
  field?: string;
  initial: string;
  states: readonly string[];
  final: readonly string[];
  transitions: readonly TransitionDef[];
  /** Full pre-checks (may read $input/$note). */
  pre: Record<string, Behaviour>;
  /** Pre-checks that don't need input — used to grey out actions in the UI. */
  probe: Record<string, Behaviour>;
  effects: Record<string, Behaviour>;
  timeouts: readonly TimeoutDef[];
}

// ── procedures ────────────────────────────────────────────────────────────────

export interface ProcedureDef {
  name: string;
  kebab: string;
  label: string;
  /** Subject entity name for row actions; undefined for collection actions. */
  entity?: string;
  roles: readonly string[];
  when?: readonly string[];
  /** L9: the same Idempotency-Key gets the first answer back */
  idempotent?: boolean;
  input?: ZodType;
  probe?: Behaviour;
  pre?: Behaviour;
  run: (ctx: StepCtx) => Promise<Record<string, unknown> | void>;
}

export interface AvailableAction {
  kind: 'transition' | 'procedure';
  name: string;
  enabled: boolean;
  reason?: string;
}

export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}

// ── what the features register (their types live here: the registry names them in every app, the features only where used)

/** T1: a schedule (the schedules feature): steps run as the system on a timetable. */
export interface ScheduleDef {
  name: string;
  every: import('./every').Every;
  /** what it was written as ("day at 09:00") */
  text: string;
  run: Behaviour;
}

/** P2: a background job (the jobs feature): one row's work, a batch at a time. */
export interface JobDef {
  label: string;
  roles: readonly string[];
  entity: string;
  batch: number;
  input?: ZodType;
  /** which rows it walks, given the job's inputs */
  where: (ctx: StepCtx) => Promise<Record<string, unknown>>;
  /** one row's work (`ctx.row` is the row) */
  run: (ctx: StepCtx) => Promise<void>;
}

/** L8: a setting an admin may change while the app runs (the settings feature). */
export interface EditableSetting {
  type: 'int' | 'money' | 'string' | 'boolean' | 'duration';
  roles: readonly string[];
  label: string;
  hint?: string;
  /** the spec's value (with its env override): what "reset" goes back to */
  default: unknown;
}

/** U1–U9, A9: the account lifecycle (`backend.auth`; the account feature). */
export interface AuthConfig {
  appName: string;
  /** password reset by email */
  reset: boolean;
  /** roles that confirm their address before they can sign in (new sign-ups only) */
  verify: readonly string[];
  /** who may invite people, and to which roles */
  invite: { by: readonly string[]; roles: readonly string[] };
  /** offered to everyone who wants it; required for these roles (workspace roles too) */
  twoFactor: { offered: boolean; require: readonly string[] };
  magicLink: boolean;
  deleteAccount: boolean;
  /** who manages accounts (the user admin) */
  admin: readonly string[];
  /** roles an admin may give or take away: those with no profile record of their own */
  plainRoles: readonly string[];
  roleLabels: Record<string, string>;
}

/** A1: workspaces (`backend.tenancy`; the tenancy feature). */
export interface TenancyConfig {
  /** the workspace entity, and the field its name is in */
  entity: string;
  delegate: string;
  nameField: string;
  /** workspace roles, most powerful first (the first one owns a workspace) */
  roles: readonly string[];
  roleLabels: Record<string, string>;
  /** roles that invite people and change members' roles */
  manage: readonly string[];
  /** account roles that may start a workspace */
  create: readonly string[];
  /** entities whose rows belong to one workspace (they carry `workspaceId`) */
  tenantEntities: readonly string[];
  /** P23/KH3: plans and their limits, by the value of the workspace's plan field */
  plans?: { field: string; limits: Record<string, { seats?: number; priceCents?: number }>; billingDay?: number };
  /** A11: workspace owners may define their own roles (a built-in role, less some abilities) */
  customRoles: boolean;
  /** anyone may sign up and start a workspace in one step */
  signUp: boolean;
}

/** What the rest of the platform asks the tenancy feature. */
export interface TenancyHooks {
  /** an invitation to a workspace, accepted (a new account, or one that exists and is signed in) */
  acceptInvite(token: { id: string; email: string; data: unknown; createdById: string | null }, who: { password: string; firstName: string; lastName: string }, req: unknown, res: unknown): Promise<unknown>;
  /** the workspace roles an account holds anywhere */
  rolesOf(userId: string): Promise<string[]>;
}

/** A notification to send (in the app and/or by email): the notifications feature delivers it. */
export interface NotificationInput {
  title: string;
  body?: string | null;
  link?: string | null;
  entity?: string | null;
  recordId?: string | null;
  /** A category the person can filter by (`notify.kind`): "approvals", "messages"… */
  kind?: string | null;
  /** Who caused it, shown as an avatar in a feed. */
  actorId?: string | null;
  /** P1: where it goes — in the app (the default) and/or by email through the Outbox */
  channels?: readonly ('app' | 'email')[];
}

/** What sends notifications (set by the notifications feature; absent in an app that sends none). */
export interface Notifier {
  send(tx: Tx, to: { users?: (string | null | undefined)[]; roles?: string[] }, n: NotificationInput): Promise<string[]>;
}
