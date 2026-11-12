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
  role: string;
  system?: boolean;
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
}

export type Behaviour<Row = any, Input = any> = (ctx: StepCtx<Row, Input>) => Promise<void>;

// ── entities ──────────────────────────────────────────────────────────────────

export type FieldKind = 'string' | 'text' | 'int' | 'money' | 'boolean' | 'date' | 'datetime' | 'enum' | 'relation';

export interface FieldMeta {
  type: FieldKind;
  optional?: boolean;
  values?: readonly string[];
  target?: string;
  fk?: string;
  external?: boolean;
}

export interface RelationMeta {
  target: string;
  fk: string;
  /** Prisma select for the label columns of the related row. */
  select: Record<string, true>;
  label: readonly string[];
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
}

export interface EntityMeta {
  name: string;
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
  /** list query params: enum and boolean fields, relation FKs, and unique scalar fields (matched exactly) */
  facets: { enums: readonly string[]; booleans: readonly string[]; fks: readonly string[]; keys?: readonly string[] };
  dateField?: string;
  numeric: readonly string[];
  audit: boolean;
  numbering?: { field: string; seq: string; prefix: string; pad: number; start: number };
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
  invariants?: { create?: Behaviour; update?: Behaviour; delete?: Behaviour };
  /** The field that keeps a hand-made order (`ui.rank`). */
  rank?: string;
  /** Files on a record: what may be added, and by whom. */
  attachments?: { accept: readonly string[]; maxMb?: number; max: number; add: readonly string[]; remove: 'uploader' | readonly string[] };
  hooks?: { afterWrite?: Behaviour; afterDelete?: Behaviour };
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
  afterMs?: number;
  setting?: string;
  where?: Record<string, unknown>;
}

export interface WorkflowDef {
  name: string;
  entity: string;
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
