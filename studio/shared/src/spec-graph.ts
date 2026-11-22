/**
 * The Spec stage's view of a CodeCraft spec: raw manifest entities and workflow files (as the
 * generator reads them, docs/app-spec/FORMAT.md §3.3 and §5) turned into ERD tables and relations
 * and into state machines a viewer can draw. Browser-safe: no generator imports. The Spec agents,
 * the API and the web all read specs through this one file.
 */
import { mentionsAdmin } from './contract';

/** A manifest field: the `"type[!unique][?][=default]"` shorthand, an enum, or a relation. */
export type RawField =
  | string
  | { values: string[]; optional?: boolean; default?: string }
  | { relation: string; onDelete: string; optional?: boolean; unique?: boolean; inverse?: string };

export type RawEntity = {
  model: string;
  label?: string[];
  fields: Record<string, RawField>;
  system?: string[];
  numbering?: { field: string; prefix: string; pad: number; start?: number };
  unique?: string[][];
  audit?: boolean;
  expose?: 'crud' | 'none';
  [key: string]: unknown;
};

export type RawTransition = {
  action: string;
  label?: string;
  from: string | string[];
  to: string;
  roles: string;
  input?: Record<string, unknown>;
  pre?: Record<string, unknown>;
  effects?: unknown[];
  timeout?: { after: string; since: string };
  ui?: Record<string, unknown>;
};

export type RawWorkflow = {
  kind: string;
  name?: string;
  label?: string;
  subject?: string;
  initial?: string;
  states?: string[];
  final?: string[];
  transitions?: RawTransition[];
  procedures?: { name: string; label: string; subject?: string; roles: string; steps: unknown[] }[];
  role?: string;
  principal?: string;
  [key: string]: unknown;
};

export type RawRole = { name: string; label: string; staff: boolean; description?: string };

/** The data part of a spec: what the Spec stage writes and the Build may not change. */
export type SpecModel = { roles: RawRole[]; entities: RawEntity[]; workflows: RawWorkflow[] };

/* ---------- fields ---------- */

export type FieldInfo = {
  name: string;
  type: 'string' | 'text' | 'int' | 'money' | 'boolean' | 'date' | 'datetime' | 'enum' | 'relation' | 'unknown';
  optional: boolean;
  unique: boolean;
  default?: string;
  values?: string[];
  target?: string;
  onDelete?: string;
};

const SHORTHAND = /^(string|text|int|money|boolean|date|datetime)(!unique)?(\?)?(?:=(.*))?$/;

export function fieldInfo(name: string, raw: RawField): FieldInfo {
  if (typeof raw === 'string') {
    const m = SHORTHAND.exec(raw);
    if (!m) return { name, type: 'unknown', optional: false, unique: false };
    return { name, type: m[1] as FieldInfo['type'], unique: !!m[2], optional: !!m[3], default: m[4] };
  }
  if ('values' in raw) return { name, type: 'enum', values: raw.values, optional: !!raw.optional, unique: false, default: raw.default };
  // a relation to User is optional when it may be cleared (SetNull)
  return { name, type: 'relation', target: raw.relation, onDelete: raw.onDelete, optional: !!raw.optional || raw.onDelete === 'SetNull', unique: !!raw.unique };
}

/* ---------- the ERD ---------- */

export type ErdColumn = { name: string; type: string; pk?: boolean; fk?: boolean; unique?: boolean; nullable?: boolean; system?: boolean };
export type ErdTable = {
  id: string;
  label: string;
  kind: 'table' | 'enum';
  /** `base`: the sign-in tables every app starts with; `app`: this app's own. */
  layer: 'base' | 'app';
  columns: ErdColumn[];
};
export type ErdRelation = { id: string; from: string; to: string; column: string; optional: boolean; oneToOne: boolean; onDelete?: string };
export type ErdDoc = { tables: ErdTable[]; relations: ErdRelation[] };

const col = (name: string, type: string, extra: Partial<ErdColumn> = {}): ErdColumn => ({ name, type, ...extra });

/**
 * The tables every generated app already has: sign-in, sessions and notifications. The Role enum lists the app's own
 * roles, and ADMIN only when the app has an administrator (the platform's built-in ADMIN and USER values, which no one
 * in a Studio app holds, are left out of the picture).
 */
export function baseTables(roles: string[] = [], admin = false, notifications = true): ErdDoc {
  return {
    tables: [
      {
        id: 'User', label: 'User', kind: 'table', layer: 'base',
        columns: [
          col('id', 'String', { pk: true }), col('email', 'String', { unique: true }), col('passwordHash', 'String'),
          col('firstName', 'String'), col('lastName', 'String'), col('role', 'Role'), col('isActive', 'Boolean'),
          col('createdAt', 'DateTime', { system: true }), col('updatedAt', 'DateTime', { system: true }),
        ],
      },
      {
        id: 'RefreshToken', label: 'Refresh token', kind: 'table', layer: 'base',
        columns: [
          col('id', 'String', { pk: true }), col('userId', 'String', { fk: true }), col('tokenHash', 'String'),
          col('expiresAt', 'DateTime'), col('revoked', 'Boolean'), col('createdAt', 'DateTime', { system: true }),
        ],
      },
      // only an app that sends or shows notifications has this table (the generator's notifications feature)
      ...(notifications ? [{
        id: 'Notification', label: 'Notification', kind: 'table' as const, layer: 'base' as const,
        columns: [
          col('id', 'String', { pk: true }), col('userId', 'String', { fk: true }), col('title', 'String'),
          col('body', 'String', { nullable: true }), col('link', 'String', { nullable: true }), col('entity', 'String', { nullable: true }),
          col('recordId', 'String', { nullable: true }), col('kind', 'String', { nullable: true }), col('actorId', 'String', { nullable: true }),
          col('readAt', 'DateTime', { nullable: true }), col('createdAt', 'DateTime', { system: true }),
        ],
      }] : []),
      { id: 'Role', label: 'Role', kind: 'enum', layer: 'base', columns: [...(admin ? ['ADMIN'] : []), ...roles.filter((r) => r !== 'ADMIN')].map((r) => col(r, 'value')) },
    ],
    relations: [
      { id: 'RefreshToken.userId', from: 'RefreshToken', to: 'User', column: 'userId', optional: false, oneToOne: false, onDelete: 'Cascade' },
      ...(notifications ? [{ id: 'Notification.userId', from: 'Notification', to: 'User', column: 'userId', optional: false, oneToOne: false, onDelete: 'Cascade' }] : []),
    ],
  };
}

const PRISMA_TYPE: Record<string, string> = {
  string: 'String', text: 'String', int: 'Int', money: 'Int', boolean: 'Boolean', date: 'DateTime', datetime: 'DateTime',
};

/** One entity as an ERD table, with the columns the generator adds (FORMAT §3.3). */
export function entityTable(e: RawEntity, hasWorkflow: boolean): { table: ErdTable; relations: ErdRelation[] } {
  const columns: ErdColumn[] = [col('id', 'String', { pk: true })];
  const relations: ErdRelation[] = [];
  for (const [name, raw] of Object.entries(e.fields ?? {})) {
    const f = fieldInfo(name, raw);
    if (f.type === 'relation') {
      columns.push(col(`${name}Id`, 'String', { fk: true, unique: f.unique, nullable: f.optional }));
      relations.push({ id: `${e.model}.${name}`, from: e.model, to: f.target!, column: `${name}Id`, optional: f.optional, oneToOne: f.unique, onDelete: f.onDelete });
    } else if (f.type === 'enum') {
      columns.push(col(name, `${e.model}${name[0].toUpperCase()}${name.slice(1)}`, { nullable: f.optional }));
    } else {
      columns.push(col(name, PRISMA_TYPE[f.type] ?? '?', { unique: f.unique, nullable: f.optional }));
    }
  }
  if (hasWorkflow) columns.push(col('state', `${e.model}State`, { system: true }));
  if (e.audit) columns.push(col('createdById', 'String', { system: true, nullable: true }), col('updatedById', 'String', { system: true, nullable: true }));
  columns.push(col('createdAt', 'DateTime', { system: true }), col('updatedAt', 'DateTime', { system: true }));
  return { table: { id: e.model, label: e.model.replace(/([a-z0-9])([A-Z])/g, '$1 $2'), kind: 'table', layer: 'app', columns }, relations };
}

/**
 * Does the app send or show notifications — so does it get the Notification table? The generator's rule
 * (tools/modctl/src/app/emit/platform.ts `usesNotifications`): a notify step, chat, comments, sharing, or a bell, a
 * notification centre or a notifications block on a page.
 */
export function needsNotifications(p: { entities?: RawEntity[]; workflows?: RawWorkflow[]; ui?: unknown; chat?: boolean }): boolean {
  if (p.chat) return true;
  if ((p.entities ?? []).some((e) => !!(e as { comments?: unknown }).comments || !!(e as { share?: unknown }).share)) return true;
  if (/"notify"\s*:\s*\{/.test(JSON.stringify([p.entities ?? [], p.workflows ?? []]))) return true;
  return /notificationCenter|"bell"|"notifications"/.test(JSON.stringify(p.ui ?? null));
}

/** The whole diagram: the base tables, then this app's entities and every relation between them. */
export function erdOf(model: Partial<SpecModel>): ErdDoc {
  const subjects = new Set((model.workflows ?? []).filter((w) => w.kind === 'stateMachine').map((w) => w.subject));
  const doc = baseTables((model.roles ?? []).map((r) => r.name), mentionsAdmin(model.entities, model.workflows));
  for (const e of model.entities ?? []) {
    const { table, relations } = entityTable(e, subjects.has(e.model));
    doc.tables.push(table);
    doc.relations.push(...relations);
  }
  return doc;
}

/* ---------- workflows ---------- */

export type MachineTransition = {
  action: string;
  label: string;
  from: string[];
  to: string;
  roles: string[];
  /** Fired by the system (a timer or a trigger) rather than a person. */
  system: boolean;
  guarded: boolean;
  effects: string[];
  timeout?: string;
  input: string[];
};
export type Machine = { name: string; label: string; subject: string; initial: string; states: string[]; final: string[]; transitions: MachineTransition[] };

const arr = (x: string | string[] | undefined) => (Array.isArray(x) ? x : x ? [x] : []);
const human = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

/** A state-machine workflow file as a drawable machine; null for other kinds. */
export function machineOf(w: RawWorkflow): Machine | null {
  if (w.kind !== 'stateMachine' || !w.subject || !w.states?.length) return null;
  return {
    name: w.name ?? `${w.subject}Flow`,
    label: w.label ?? `${human(w.subject)} flow`,
    subject: w.subject,
    initial: w.initial ?? w.states[0],
    states: w.states,
    final: w.final ?? [],
    transitions: (w.transitions ?? []).map((t) => {
      const roles = String(t.roles ?? '').split('|').map((r) => r.trim()).filter(Boolean);
      return {
        action: t.action,
        label: t.label ?? human(t.action),
        from: arr(t.from),
        to: t.to,
        roles: roles.filter((r) => r !== 'system'),
        system: roles.includes('system'),
        guarded: !!t.pre && Object.keys(t.pre).length > 0,
        effects: (t.effects ?? []).map((s) => (s && typeof s === 'object' ? Object.keys(s)[0] ?? 'step' : 'step')),
        timeout: t.timeout ? `after ${t.timeout.after} since ${t.timeout.since}` : undefined,
        input: Object.keys(t.input ?? {}),
      };
    }),
  };
}

/** What a non-state-machine workflow file is, in a line ("Sign-up for PATIENT → Patient"). */
export function workflowSummary(w: RawWorkflow): string {
  if (w.kind === 'registration') return `Sign-up for ${w.role} → ${w.principal}`;
  if (w.kind === 'procedures') return `${w.procedures?.length ?? 0} procedure${w.procedures?.length === 1 ? '' : 's'}`;
  if (w.kind === 'stateMachine') return `${w.states?.length ?? 0} states · ${w.transitions?.length ?? 0} moves`;
  return w.kind;
}

/** The key a workflow file is stored under (`workflows/<key>.workflow.json`). */
export function workflowKey(w: RawWorkflow): string {
  return w.name ?? (w.kind === 'registration' ? `${String(w.role ?? 'signup').toLowerCase()}Signup` : w.kind);
}

/* ---------- the frozen data model ---------- */

const DATA_KEYS = ['model', 'fields', 'system', 'numbering', 'unique', 'audit', 'expose'] as const;

/** A stable string of everything the Build may not change: roles, entities' data keys, workflows. */
export function dataFingerprint(model: SpecModel): string {
  const sort = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sort((v as Record<string, unknown>)[k])])) : v;
  const entities = [...model.entities]
    .sort((a, b) => a.model.localeCompare(b.model))
    .map((e) => Object.fromEntries(DATA_KEYS.filter((k) => e[k] !== undefined).map((k) => [k, e[k]])));
  const workflows = [...model.workflows].sort((a, b) => workflowKey(a).localeCompare(workflowKey(b)));
  return JSON.stringify(sort({ roles: model.roles.map((r) => r.name).sort(), entities, workflows }));
}
