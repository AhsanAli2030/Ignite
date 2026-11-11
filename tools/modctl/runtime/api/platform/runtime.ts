import { BadRequestException, Injectable } from '@nestjs/common';
import { Clock } from './clock';
import { httpError } from './errors';
import { NotificationService, type NotificationInput } from './notifications';
import { InvalidCardError, PaymentGateway, type CardInput, type ChargeResult } from './payments';
import { AppRegistry } from './registry';
import { SequenceService } from './sequence';
import type { Actor, StepCtx, Tx } from './types';

/** What `rt.fire` needs from the workflow engine (attached at boot — no DI cycle). */
export interface Firer {
  fire(
    tx: Tx,
    parent: StepCtx,
    workflow: string,
    id: string,
    action: string,
    opts: { note?: string | null; input?: Record<string, unknown>; when?: readonly string[]; require?: boolean },
  ): Promise<boolean>;
}

export function parseIsoDuration(raw: string): number {
  const m = /^(-)?P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(raw).trim());
  if (!m) throw new Error(`invalid ISO-8601 duration "${raw}"`);
  const [, neg, d, h, mi, s] = m;
  const ms = ((+(d ?? 0) * 24 + +(h ?? 0)) * 60 + +(mi ?? 0)) * 60_000 + +(s ?? 0) * 1000;
  return neg ? -ms : ms;
}

/**
 * `rt` — the small API compiled behaviour calls. Everything that touches time,
 * money formatting, notifications, numbering, triggers or payments goes
 * through here so generated code stays declarative and testable.
 */
@Injectable()
export class Runtime {
  private firer?: Firer;
  /** The stay engine, for compiled `stay` steps (set by StayEngine itself; absent in apps without stays). */
  stay?: import('./stay').StayEngine;
  dispatch?: import('./dispatch').DispatchEngine;

  constructor(
    readonly clock: Clock,
    readonly registry: AppRegistry,
    readonly notifications: NotificationService,
    readonly sequences: SequenceService,
    readonly payments: PaymentGateway,
  ) {}

  attach(firer: Firer): void {
    this.firer = firer;
  }

  /** One of the app's checked TypeScript functions (a `call` expression). */
  fn(name: string): (...a: unknown[]) => any {
    const f = this.registry.functions.get(name);
    if (!f) throw new Error(`unknown function ${name}`);
    return f as (...a: unknown[]) => any;
  }

  // ── time ────────────────────────────────────────────────────────────────────
  now(): Date {
    return this.clock.now();
  }
  ms(x: unknown): number | null {
    if (x == null) return null;
    if (x instanceof Date) return x.getTime();
    if (typeof x === 'string') return new Date(x).getTime();
    return Number(x);
  }
  shift(d: unknown, ms: number): Date | null {
    const t = this.ms(d);
    return t == null ? null : new Date(t + ms);
  }
  /** Whole days from `a` to `b`: exact for dates (stored at midnight UTC), elapsed full days for datetimes; 0 when either is missing. */
  days(a: unknown, b: unknown): number {
    const x = this.ms(a);
    const y = this.ms(b);
    if (x == null || y == null || Number.isNaN(x) || Number.isNaN(y)) return 0;
    const diff = (y - x) / 86_400_000;
    return diff < 0 ? -Math.floor(-diff) : Math.floor(diff);
  }
  durationMs(iso: unknown): number {
    return parseIsoDuration(String(iso));
  }

  /**
   * One field's condition in a compiled `where` whose value comes from data. Prisma ignores an
   * undefined value — the condition would vanish and match every row — so an undefined value (or
   * operator value) becomes a condition that matches nothing.
   */
  where<T>(cond: T): T {
    const values = cond !== null && typeof cond === 'object' && !(cond instanceof Date) ? Object.values(cond as object) : [cond];
    return (values.some((v) => v === undefined) ? { in: [] } : cond) as T;
  }

  // ── numbers & text ──────────────────────────────────────────────────────────
  mulDiv(a: unknown, b: unknown, c: unknown, round: 'halfUp' | 'floor' = 'halfUp'): number {
    const A = Number(a ?? 0);
    const B = Number(b ?? 0);
    const C = Number(c ?? 0);
    if (!C) return 0;
    const v = (A * B) / C;
    return round === 'floor' ? Math.floor(v) : Math.round(v);
  }
  money(cents: unknown): string {
    return new Intl.NumberFormat(this.registry.locale, { style: 'currency', currency: this.registry.currency }).format(Number(cents ?? 0) / 100);
  }
  str(x: unknown): string {
    if (x == null) return '';
    if (x instanceof Date) return x.toISOString().slice(0, 10);
    return String(x);
  }
  date(x: unknown): string {
    const t = this.ms(x);
    return t == null ? '' : new Date(t).toLocaleDateString(this.registry.locale, { timeZone: 'UTC', dateStyle: 'medium' });
  }
  datetime(x: unknown): string {
    const t = this.ms(x);
    return t == null ? '' : new Date(t).toLocaleString(this.registry.locale, { dateStyle: 'medium', timeStyle: 'short' });
  }
  /** `{plural:$n|# night|# nights}`: the locale's form for the count, # written as the number. */
  plural(x: unknown, one: string, other: string): string {
    const n = Number(x ?? 0);
    const form = new Intl.PluralRules(this.registry.locale).select(n) === 'one' ? one : other;
    return form.replace(/#/g, new Intl.NumberFormat(this.registry.locale).format(n));
  }

  // ── control ─────────────────────────────────────────────────────────────────
  fail(status: number, message: string): never {
    throw httpError(status, message);
  }

  // ── side effects ────────────────────────────────────────────────────────────
  notify(tx: Tx, to: { users?: (string | null | undefined)[]; roles?: string[] }, n: NotificationInput): Promise<void> {
    return this.notifications.send(tx, to, n);
  }

  /** Next human-readable number for an entity with `numbering`. */
  async number(tx: Tx, entity: string): Promise<string> {
    const meta = this.registry.entity(entity);
    if (!meta.numbering) throw new Error(`${entity} has no numbering`);
    return this.sequences.format(tx, meta.numbering);
  }

  /** Append a workflow history event (also used for creation). */
  async event(
    tx: Tx,
    actor: Actor,
    e: { workflow: string; entity: string; recordId: string; from: string | null; to: string; action: string; note?: string | null; cause?: string | null },
  ): Promise<void> {
    await tx.workflowEvent.create({
      data: {
        workflow: e.workflow,
        entity: e.entity,
        recordId: e.recordId,
        from: e.from,
        to: e.to,
        action: e.action,
        actorId: actor.id,
        actorRole: actor.role,
        note: e.note ?? null,
        cause: e.cause ?? null,
        createdAt: this.clock.now(),
      },
    });
  }

  /** Record that a workflow subject was created (initial state) by a step/CRUD/capability. */
  async created(tx: Tx, actor: Actor, entity: string, recordId: string, cause?: string | null): Promise<void> {
    const meta = this.registry.entity(entity);
    if (!meta.workflow) return;
    await this.event(tx, actor, {
      workflow: meta.workflow.name,
      entity,
      recordId,
      from: null,
      to: meta.workflow.initial,
      action: 'create',
      cause: cause ?? null,
    });
  }

  fire(
    tx: Tx,
    parent: StepCtx,
    workflow: string,
    id: string | null | undefined,
    action: string,
    opts: { note?: string | null; input?: Record<string, unknown>; when?: readonly string[]; require?: boolean } = {},
  ): Promise<boolean> {
    if (!this.firer) throw new Error('workflow engine not attached');
    if (!id) {
      if (opts.require) this.fail(409, `Nothing to ${action}`);
      return Promise.resolve(false);
    }
    return this.firer.fire(tx, parent, workflow, id, action, opts);
  }

  async charge(amountCents: number, card: CardInput, reference: string): Promise<ChargeResult> {
    try {
      return await this.payments.charge({ amountCents, currency: this.registry.currency, card, reference });
    } catch (err) {
      if (err instanceof InvalidCardError) throw new BadRequestException({ message: err.message, statusCode: 400 });
      throw err;
    }
  }
}
