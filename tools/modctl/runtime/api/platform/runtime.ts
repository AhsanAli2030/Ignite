import { BadRequestException, Injectable } from '@nestjs/common';
import { Clock } from './clock';
import { Fx } from './fx';
import { parseIsoParts } from './value-utils';
import { httpError } from './errors';
import { AttachmentService } from './attachments';
import { ChatService } from './chat';
import { LiveBus } from './live';
import { InvalidCardError, PaymentGateway, type CardInput, type ChargeResult } from './payments';
import { AppRegistry } from './registry';
import { ScopeService } from './scope';
import { SequenceService } from './sequence';
import type { Actor, StepCtx, Tx, NotificationInput, Notifier } from './types';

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


/** Fixed milliseconds of a duration (a calendar month counts 30 days here; to add one, use `shiftIso`). */
export function parseIsoDuration(raw: string): number {
  const p = parseIsoParts(raw);
  return p.ms + p.months * 30 * 86_400_000;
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
  /** The one way rows are written, so an entity's rules hold whoever writes (set by WriteGateway itself at boot). */
  write!: import('./write').WriteGateway;
  /** The richer field types' values: conversions, kept values and rollups (set by Values itself at boot). */
  values!: import('./values').Values;
  /** The functions compiled expressions call: text, numbers, dates in the app's time zone, formats, moment tokens. */
  readonly fx: Fx;
  /** In-app notifications (set by the notifications feature; absent in an app that sends none). */
  notifications?: Notifier;
  /** P1: email through the Outbox (set by the outbox feature; absent in apps that send none). */
  outbox?: {
    send(tx: Tx, m: { to: unknown; subject: string; text: string; template?: string; cta?: { label: string; url: string } | null }): Promise<number>;
  };
  /** U2: what a sign-up does for its account (set by the account feature). */
  account?: {
    signedUp(tx: Tx, user: { id: string; email: string; role: string; firstName: string }): Promise<void>;
    mustVerify(role: string): boolean;
  };
  /** A1: workspaces (set by the tenancy feature). */
  tenancy?: import('./types').TenancyHooks;
  /** P2: background jobs (set by the jobs feature). */
  jobs?: { enqueue(tx: Tx, actor: Actor, name: string, input?: Record<string, unknown>): Promise<string> };
  /** Work the server does by itself each tick (schedules, the Outbox, jobs): the test hook runs them all at once. */
  readonly workers: { name: string; run(asOf: Date): Promise<unknown> }[] = [];
  /** L9: first answers per Idempotency-Key (set by the idempotency feature; absent in apps without idempotent actions). */
  idempotency?: {
    find(tx: Tx, userId: string, procedure: string, key: string): Promise<unknown | null>;
    claim(tx: Tx, userId: string, procedure: string, key: string): Promise<void>;
    save(tx: Tx, userId: string, procedure: string, key: string, response: unknown): Promise<void>;
  };

  constructor(
    readonly clock: Clock,
    readonly registry: AppRegistry,
    readonly sequences: SequenceService,
    readonly payments: PaymentGateway,
    readonly live: LiveBus,
    readonly files: AttachmentService,
    readonly chat: ChatService,
    readonly scope: ScopeService,
  ) {
    this.fx = new Fx(
      () => this.registry.timezone,
      () => this.registry.locale,
      () => this.clock.now(),
      () => this.registry.settings,
    );
  }

  /**
   * S2: an id an action's input carries names a row the caller could read, matching the input's `where`. A machine
   * call (a trigger, a timer: `via` is set) keeps the `where` and skips the ownership part.
   */
  async ref(tx: Tx, ctx: Pick<StepCtx, 'actor' | 'via'>, entity: string, id: unknown, field: string, where?: Record<string, unknown>): Promise<void> {
    const actor = ctx.via ? { ...ctx.actor, system: true } : ctx.actor;
    await this.scope.assertRef(tx, entity, id, actor, field, where);
  }

  /** `chat` step: the app says something in a record's chat. */
  chatSay(tx: Tx, entity: string, recordId: string, text: string): Promise<void> {
    return this.chat.say(tx, entity, recordId, text);
  }

  /** A form's staged files (its `attachments` token) become this record's, inside the same write. */
  attachFiles(tx: Tx, actor: Actor, stage: string, entity: string, recordId: string): Promise<number> {
    return this.files.claim(tx, actor, stage, entity, recordId);
  }

  /** Rows of this entity changed: pages showing it re-read once the write commits (`record.changed`). */
  touched(entity: string): void {
    this.live.touched(entity);
  }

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
  /** Minor units per major unit of the app's currency: 100 for USD, 1 for JPY, 1000 for KWD (S9). */
  get minor(): number {
    const digits = new Intl.NumberFormat('en', { style: 'currency', currency: this.registry.currency }).resolvedOptions().maximumFractionDigits ?? 2;
    return 10 ** digits;
  }
  money(cents: unknown): string {
    return new Intl.NumberFormat(this.registry.locale, { style: 'currency', currency: this.registry.currency }).format(Number(cents ?? 0) / this.minor);
  }
  str(x: unknown): string {
    if (x == null) return '';
    if (x instanceof Date) return x.toISOString().slice(0, 10);
    return String(x);
  }
  /** A date (stored as midnight UTC) as the locale writes it; `moment`: the day a moment falls on in the app's zone (T7). */
  date(x: unknown, moment = false): string {
    const t = this.ms(x);
    return t == null ? '' : new Date(t).toLocaleDateString(this.registry.locale, { timeZone: moment ? this.registry.timezone : 'UTC', dateStyle: 'medium' });
  }
  /** T7: a moment as the app's clock shows it (its time zone), not the server's. */
  datetime(x: unknown): string {
    const t = this.ms(x);
    return t == null ? '' : new Date(t).toLocaleString(this.registry.locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: this.registry.timezone });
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

  /**
   * A new or changed link (`from` → `to`, two rows of one entity) may not close a loop: walk on from `to` and fail if the
   * walk comes back to `from`. Every write to the link entity waits its turn on one counter row, so two links made at
   * the same moment can't each pass and close a loop between them.
   */
  async acyclic(tx: Tx, a: { entity: string; delegate: string; fromFk: string; toFk: string; message: string }, row: Record<string, unknown>): Promise<void> {
    const from = row[a.fromFk] as string | null | undefined;
    const to = row[a.toFk] as string | null | undefined;
    if (!from || !to) return;
    if (from === to) this.fail(409, a.message);
    const name = `acyclic:${a.entity}`;
    await tx.appSequence.upsert({ where: { name }, create: { name, value: 1 }, update: { value: { increment: 1 } } });
    const db = (tx as unknown as Record<string, { findMany: (q: unknown) => Promise<Record<string, string>[]> }>)[a.delegate];
    const seen = new Set<string>([to]);
    let frontier = [to];
    while (frontier.length) {
      const next = await db.findMany({ where: { [a.fromFk]: { in: frontier }, id: { not: row.id } }, select: { [a.toFk]: true } });
      frontier = [];
      for (const n of next) {
        const id = n[a.toFk];
        if (id === from) this.fail(409, a.message);
        if (id && !seen.has(id)) {
          seen.add(id);
          frontier.push(id);
        }
      }
      if (seen.size > 5000) this.fail(409, 'Too many links to check for a loop');
    }
  }

  // ── side effects ────────────────────────────────────────────────────────────
  /** In the app and/or by email (P1: `channels`), to those of the people named who may read the record. */
  async notify(tx: Tx, to: { users?: (string | null | undefined)[]; roles?: string[] }, n: NotificationInput): Promise<void> {
    if (!this.notifications) throw new Error('this app sends no notifications: its spec has no notify step (run app:gen)');
    const told = await this.notifications.send(tx, to, n);
    if (n.channels?.includes('email') && told.length) {
      if (!this.outbox) throw new Error('this app sends no email: its spec has no email channel (run app:gen)');
      const web = (process.env.APP_WEB_URL ?? '').replace(/\/$/, '');
      await this.outbox.send(tx, { to: told, subject: n.title, text: n.body ?? n.title, cta: n.link ? { label: n.title, url: n.link.startsWith('http') ? n.link : `${web}${n.link}` } : null });
    }
  }

  /**
   * Next human-readable number for an entity with `numbering`. D19: a series per year (`INV-2026-0001`) or per parent
   * record (each project's tasks from 1): the row being created says which.
   */
  async number(tx: Tx, entity: string, row?: Record<string, unknown>): Promise<string> {
    const meta = this.registry.entity(entity);
    const n = meta.numbering;
    if (!n) throw new Error(`${entity} has no numbering`);
    // A1: each workspace counts from the start on its own
    const ws = meta.tenant && typeof row?.workspaceId === 'string' ? `@${row.workspaceId}` : '';
    if (!n.per && !ws) return this.sequences.format(tx, n);
    if (!n.per) return `${n.prefix}${String(await this.sequences.next(tx, `${n.seq}${ws}`.slice(0, 191), n.start)).padStart(n.pad, '0')}`;
    if (n.per === 'year') {
      const year = new Intl.DateTimeFormat('en-CA', { timeZone: this.registry.timezone, year: 'numeric' }).format(this.now());
      const v = await this.sequences.next(tx, `${n.seq}${ws}:${year}`.slice(0, 191), n.start);
      return `${n.prefix}${year}-${String(v).padStart(n.pad, '0')}`;
    }
    const fk = meta.fields[n.per]?.fk ?? `${n.per}Id`;
    const parent = row?.[fk];
    if (typeof parent !== 'string' || !parent) this.fail(400, `${n.per} is required to number a ${entity}`);
    const v = await this.sequences.next(tx, `${n.seq}:${parent}`.slice(0, 191), n.start);
    return `${n.prefix}${String(v).padStart(n.pad, '0')}`;
  }

  /**
   * A1: the workspace a compiled step writes into: the request's, else (a timer, a schedule) the row it runs for.
   */
  ws(ctx: { actor: Actor; row?: unknown }): string {
    const ws = ctx.actor.ws ?? ((ctx.row as { workspaceId?: unknown } | null | undefined)?.workspaceId as string | undefined);
    if (!ws) this.fail(400, 'This needs a workspace: run it from inside one');
    return ws as string;
  }

  /** A1: a compiled step's query over a tenant entity stays in the workspace it runs for (anything, for a schedule). */
  tw(ctx: { actor: Actor; row?: unknown }): Record<string, unknown> {
    const ws = ctx.actor.ws ?? ((ctx.row as { workspaceId?: unknown } | null | undefined)?.workspaceId as string | undefined);
    return ws ? { workspaceId: ws } : ctx.actor.system ? {} : { workspaceId: '__no_workspace__' };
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
