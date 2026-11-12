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
  /** The default sign-up (`POST /<app>/account/register`). */
  registration?: RegistrationConfig;
  /** Every sign-up by kebab name, when the app has more than one (`POST /<app>/account/register/<name>`). */
  readonly registrations = new Map<string, RegistrationConfig>();
  /** Chat (`backend.chat`): who may talk to whom, record chats, calls and files. */
  chat?: ChatConfig;
  currency = 'USD';
  locale = 'en-US';
  /** Effective settings (spec values with env overrides) — timers read durations here. */
  settings: Record<string, unknown> = {};
  /** Roles → principal lookup for `$actor.<principal>` and scoping. */
  principals = new Map<string, { delegate: string; userFk: string; entity: string }>();

  entity(name: string): EntityMeta {
    const meta = this.entities.get(name);
    if (!meta) throw new Error(`unknown entity ${name}`);
    return meta;
  }

  workflowFor(entity: string): WorkflowDef | undefined {
    for (const wf of this.workflows.values()) if (wf.entity === entity) return wf;
    return undefined;
  }
}
