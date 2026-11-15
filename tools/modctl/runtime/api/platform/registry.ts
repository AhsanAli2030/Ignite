import { Injectable } from '@nestjs/common';
import type { EntityMeta, ProcedureDef, WorkflowDef } from './types';
import type { ChatConfig } from './chat';
import type { CheckoutConfig } from './checkout';
import type { DispatchConfig } from './dispatch';
import type { ReadDef } from './reads';
import type { RegistrationConfig } from './registration';
import type { StayConfig } from './stay';

/**
 * Everything the generated app declares, keyed by name. Filled once by the
 * app's `<App>Registry` provider at module init; read by every engine. Keeps
 * the engines free of imports from generated code (no DI cycles).
 */
@Injectable()
export class AppRegistry {
  readonly entities = new Map<string, EntityMeta>();
  readonly workflows = new Map<string, WorkflowDef>();
  readonly procedures = new Map<string, ProcedureDef>();
  checkout?: CheckoutConfig;
  /** Date-range bookings (`kind: "stay"`). */
  stay?: StayConfig;
  /** On-demand matching (`kind: "dispatch"`). */
  dispatch?: DispatchConfig;
  /** The app's checked TypeScript functions, by name. */
  readonly functions = new Map<string, (...a: never[]) => unknown>();
  /** Named reads a page can list (`GET /<app>/reads/<name>`). */
  readonly reads = new Map<string, ReadDef>();
  /** T1: what the app runs by itself on a timetable (the schedules feature). */
  schedules?: import('./types').ScheduleDef[];
  /** P2: background jobs by name (the jobs feature). */
  readonly jobs = new Map<string, import('./types').JobDef>();
  /** P11: named reports (`GET /<app>/reports/<name>`): an entity's totals, grouped. */
  readonly reports = new Map<string, { entity: string; label: string; roles: readonly string[]; measures: readonly string[]; by?: string; period?: string; where?: Record<string, unknown> }>();
  /** The default sign-up (`POST /<app>/account/register`). */
  registration?: RegistrationConfig;
  /** Every sign-up by kebab name, when the app has more than one (`POST /<app>/account/register/<name>`). */
  readonly registrations = new Map<string, RegistrationConfig>();
  /** Chat (`backend.chat`): who may talk to whom, record chats, calls and files. */
  chat?: ChatConfig;
  currency = 'USD';
  locale = 'en-US';
  /** The app's time zone (what "today" is). */
  timezone = 'UTC';
  /** Effective settings (spec values with env overrides) — timers read durations here. */
  settings: Record<string, unknown> = {};
  /** L8: the settings that may be changed while the app runs, and by whom (the settings feature). */
  editableSettings?: Record<string, import('./types').EditableSetting>;
  /** U1–U9, A9: the account lifecycle (the account feature). */
  auth?: import('./types').AuthConfig;
  /** A5: records shared with people (set by the sharing feature): the ids shared with this person. */
  sharing?: { sharedIds(tx: import('./types').Tx, meta: EntityMeta, actor: import('./types').Actor, access?: 'view' | 'edit'): Promise<string[]> };
  /** A1: workspaces (the tenancy feature). */
  tenancy?: import('./types').TenancyConfig;
  /** Roles → principal lookup for `$actor.<principal>` and scoping. */
  principals = new Map<string, { delegate: string; userFk: string; entity: string }>();

  entity(name: string): EntityMeta {
    const meta = this.entities.get(name);
    if (!meta) throw new Error(`unknown entity ${name}`);
    return meta;
  }

  /** The entity's main state machine (the one that moves `state`). */
  workflowFor(entity: string): WorkflowDef | undefined {
    for (const wf of this.workflows.values()) if (wf.entity === entity && !wf.field) return wf;
    return undefined;
  }

  /** D15: every state machine on the entity (the main one first). */
  workflowsFor(entity: string): WorkflowDef[] {
    return [...this.workflows.values()].filter((wf) => wf.entity === entity).sort((a, b) => Number(!!a.field) - Number(!!b.field));
  }

  /** The machine whose transition this action is (action names are unique across an entity's machines). */
  workflowWith(entity: string, action: string): WorkflowDef | undefined {
    return this.workflowsFor(entity).find((wf) => wf.transitions.some((t) => t.action === action));
  }
}
