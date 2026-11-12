import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import type { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';
import { AppRegistry } from './registry';
import { Runtime } from './runtime';
import { ScopeService } from './scope';
import { TX_OPTS, withTxRetry } from './tx';
import type { Actor, AvailableAction, StepCtx, Tx, WorkflowDef } from './types';

const MAX_DEPTH = 6;

function zodMessage(err: unknown): string {
  const issues = (err as { issues?: { path: PropertyKey[]; message: string }[] })?.issues;
  if (!issues?.length) return 'Invalid input';
  return issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)).join('; ');
}

export interface ApplyOpts {
  note?: string | null;
  fields?: Record<string, unknown>;
  input?: Record<string, unknown>;
  depth: number;
  cause?: string;
  /** Set for machine calls (trigger/timer): skips role + ownership checks. */
  via?: string;
}

/**
 * Runs state-machine transitions — one pipeline for HTTP calls, triggers from
 * other workflows/procedures, and timers:
 *
 *   load → (HTTP) ownership → from-state → note/input/fields → pre (compiled)
 *   → CAS state write → history event → re-read → effects (compiled) → re-read
 *
 * All inside the caller's transaction, so a failing effect anywhere in a
 * trigger chain rolls the whole chain back.
 */
@Injectable()
export class WorkflowEngine {
  constructor(
    private prisma: PrismaService,
    private rt: Runtime,
    private registry: AppRegistry,
    private scope: ScopeService,
  ) {
    rt.attach(this);
  }

  private wfFor(entity: string): WorkflowDef {
    const wf = this.registry.workflowFor(entity);
    if (!wf) throw new NotFoundException({ message: `${entity} has no workflow`, statusCode: 404 });
    return wf;
  }

  /** HTTP: POST /<app>/<entities>/:id/transition/:action */
  async http(entity: string, id: string, action: string, actor: Actor, body: { note?: unknown; fields?: unknown; input?: unknown }) {
    const wf = this.wfFor(entity);
    const t = wf.transitions.find((x) => x.action === action);
    if (!t || !t.http) throw new NotFoundException({ message: `No action "${action}"`, statusCode: 404 });
    if (!t.roles.includes(actor.role)) throw new ForbiddenException({ message: 'You are not allowed to do that', statusCode: 403 });
    return withTxRetry(() =>
      this.prisma.$transaction(
        (tx) =>
          this.applyInTx(tx, wf, id, action, actor, {
            note: typeof body?.note === 'string' ? body.note : null,
            fields: (body?.fields as Record<string, unknown>) ?? undefined,
            input: (body?.input as Record<string, unknown>) ?? undefined,
            depth: 0,
          }),
        TX_OPTS,
      ),
    );
  }

  /** The same checks as `http`, inside a transaction someone else holds (a board's move: the transition and the new place commit together). */
  async httpInTx(tx: Tx, entity: string, id: string, action: string, actor: Actor, body: { note?: unknown; fields?: unknown; input?: unknown }) {
    const wf = this.wfFor(entity);
    const t = wf.transitions.find((x) => x.action === action);
    if (!t || !t.http) throw new NotFoundException({ message: `No action "${action}"`, statusCode: 404 });
    if (!t.roles.includes(actor.role)) throw new ForbiddenException({ message: 'You are not allowed to do that', statusCode: 403 });
    return this.applyInTx(tx, wf, id, action, actor, {
      note: typeof body?.note === 'string' ? body.note : null,
      fields: (body?.fields as Record<string, unknown>) ?? undefined,
      input: (body?.input as Record<string, unknown>) ?? undefined,
      depth: 0,
    });
  }

  async applyInTx(tx: Tx, wf: WorkflowDef, id: string, action: string, actor: Actor, opts: ApplyOpts): Promise<any> {
    const t = wf.transitions.find((x) => x.action === action);
    if (!t) throw new InternalServerErrorException(`unknown action ${wf.name}.${action}`);
    const meta = this.registry.entity(wf.entity);
    const db = (tx as any)[meta.delegate];
    const row = await db.findUnique({ where: { id } });
    if (!row) throw new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
    if (!opts.via) await this.scope.assertCanSee(tx, meta, row, actor);
    if (!t.from.includes(row.state)) {
      throw new ConflictException({
        message: `Can't ${t.label.toLowerCase()} — this ${meta.name.toLowerCase()} is ${String(row.state).toLowerCase().replace(/_/g, ' ')}`,
        statusCode: 409,
      });
    }

    let note = typeof opts.note === 'string' ? opts.note.trim() || null : null;
    if (t.note === 'required' && !note) {
      if (opts.via) note = `Automatic (${opts.via})`;
      else throw new BadRequestException({ message: t.noteMessage ?? 'Please add a note', statusCode: 400 });
    }

    let input: Record<string, unknown> = {};
    if (t.input) {
      const parsed = t.input.safeParse(opts.input ?? {});
      if (!parsed.success) throw new BadRequestException({ message: zodMessage(parsed.error), statusCode: 400 });
      input = parsed.data as Record<string, unknown>;
    }

    let current = row;
    if (t.fields.length && t.fieldsSchema) {
      // these fields have to be filled in by the time the move happens: sent with it, or already on the record
      const sent = (opts.fields ?? {}) as Record<string, unknown>;
      const held = row as Record<string, unknown>;
      const empty = (v: unknown) => v === undefined || v === null || v === '';
      const missing = t.fields.filter((f) => empty(sent[f]) && empty(held[f]));
      if (missing.length) throw new ConflictException({ message: `Fill in ${missing.map((f) => f.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()).join(', ')} first`, statusCode: 409 });
      const given = Object.fromEntries(t.fields.filter((f) => !empty(sent[f])).map((f) => [f, sent[f]]));
      if (Object.keys(given).length) {
        const parsed = (t.fieldsSchema as z.ZodObject<z.ZodRawShape>).partial().safeParse(given);
        if (!parsed.success) throw new BadRequestException({ message: zodMessage(parsed.error), statusCode: 400 });
        current = await db.update({ where: { id }, data: parsed.data as Record<string, unknown> });
      }
    }

    const cause = opts.cause ?? `${wf.name}.${action}:${id}`;
    const ctx: StepCtx = { tx, rt: this.rt, actor, row: current, input, note, depth: opts.depth, cause, via: opts.via };
    await wf.pre[action]?.(ctx);

    const { count } = await db.updateMany({ where: { id, state: row.state }, data: { state: t.to } });
    this.rt.touched(meta.name);
    if (count === 0) throw new ConflictException({ message: `${meta.name} changed concurrently — please retry`, statusCode: 409 });
    await this.rt.event(tx, actor, {
      workflow: wf.name,
      entity: wf.entity,
      recordId: id,
      from: row.state,
      to: t.to,
      action,
      note,
      cause: opts.via ? opts.via : null,
    });
    ctx.row = await db.findUnique({ where: { id } });
    await wf.effects[action]?.(ctx);
    return db.findUnique({ where: { id } });
  }

  /** Machine call from a step (`transition`) — same transaction, depth-guarded. */
  async fire(
    tx: Tx,
    parent: StepCtx,
    workflow: string,
    id: string,
    action: string,
    opts: { note?: string | null; input?: Record<string, unknown>; when?: readonly string[]; require?: boolean },
  ): Promise<boolean> {
    const wf = this.registry.workflows.get(workflow);
    if (!wf) throw new InternalServerErrorException(`unknown workflow ${workflow}`);
    const t = wf.transitions.find((x) => x.action === action);
    if (!t || !t.system) throw new InternalServerErrorException(`${workflow}.${action} cannot be triggered`);
    if (parent.depth + 1 > MAX_DEPTH) throw new InternalServerErrorException(`trigger chain too deep at ${workflow}.${action}`);
    const meta = this.registry.entity(wf.entity);
    const row = await (tx as any)[meta.delegate].findUnique({ where: { id }, select: { state: true } });
    const allowed = (opts.when ?? t.from).filter((s) => t.from.includes(s));
    if (!row || !allowed.includes(row.state)) {
      if (opts.require) {
        throw new ConflictException({
          message: `Can't ${t.label.toLowerCase()} the ${meta.name.toLowerCase()}${row ? ` (it is ${String(row.state).toLowerCase().replace(/_/g, ' ')})` : ''}`,
          statusCode: 409,
        });
      }
      return false;
    }
    await this.applyInTx(tx, wf, id, action, parent.actor, {
      note: opts.note ?? null,
      input: opts.input,
      depth: parent.depth + 1,
      via: parent.cause,
      cause: `${workflow}.${action}:${id}`,
    });
    return true;
  }

  /** What the actor may do to this record right now (transitions + procedures). */
  async available(entity: string, id: string, actor: Actor): Promise<AvailableAction[]> {
    const meta = this.registry.entity(entity);
    const wfDef = this.registry.workflowFor(entity);
    const canAct =
      !!wfDef?.transitions.some((t) => t.http && t.roles.includes(actor.role)) ||
      [...this.registry.procedures.values()].some((p) => p.entity === entity && p.roles.includes(actor.role));
    if (!meta.access.detail.includes(actor.role) && !canAct) throw new ForbiddenException({ message: 'Not permitted', statusCode: 403 });
    const row = await (this.prisma as any)[meta.delegate].findUnique({ where: { id } });
    if (!row) throw new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
    await this.scope.assertCanSee(this.prisma as unknown as Tx, meta, row, actor);
    const out: AvailableAction[] = [];
    const probe = async (fn: ((ctx: StepCtx) => Promise<void>) | undefined): Promise<string | undefined> => {
      if (!fn) return undefined;
      try {
        await fn({ tx: this.prisma as unknown as Tx, rt: this.rt, actor, row, input: {}, note: null, depth: 0, cause: 'probe' });
        return undefined;
      } catch (err) {
        if (err instanceof HttpException) {
          const r = err.getResponse() as { message?: string | string[] };
          return Array.isArray(r?.message) ? r.message.join('; ') : (r?.message ?? err.message);
        }
        throw err;
      }
    };
    const wf = this.registry.workflowFor(entity);
    if (wf) {
      for (const t of wf.transitions) {
        if (!t.http || !t.roles.includes(actor.role) || !t.from.includes(row.state)) continue;
        const reason = await probe(wf.probe[t.action]);
        out.push({ kind: 'transition', name: t.action, enabled: !reason, ...(reason ? { reason } : {}) });
      }
    }
    for (const p of this.registry.procedures.values()) {
      if (p.entity !== entity || !p.roles.includes(actor.role)) continue;
      if (p.when && !p.when.includes(row.state)) continue;
      const reason = await probe(p.probe);
      out.push({ kind: 'procedure', name: p.name, enabled: !reason, ...(reason ? { reason } : {}) });
    }
    return out;
  }

  /** The record's history, oldest first, with actor names resolved. */
  async history(entity: string, id: string, actor: Actor) {
    const meta = this.registry.entity(entity);
    if (!meta.access.detail.includes(actor.role)) throw new ForbiddenException({ message: 'Not permitted', statusCode: 403 });
    const row = await (this.prisma as any)[meta.delegate].findUnique({ where: { id } });
    if (!row) throw new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
    await this.scope.assertCanSee(this.prisma as unknown as Tx, meta, row, actor);
    const events = await this.prisma.workflowEvent.findMany({ where: { entity, recordId: id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    const ids = [...new Set(events.map((e) => e.actorId).filter((x) => x && x !== 'system'))];
    const users = ids.length
      ? await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, firstName: true, lastName: true, role: true } })
      : [];
    const byId = new Map(users.map((u) => [u.id, u]));
    return events.map((e) => {
      const u = byId.get(e.actorId);
      return {
        ...e,
        actorName: e.actorId === 'system' ? 'System' : u ? `${u.firstName} ${u.lastName}`.trim() : 'Unknown',
        self: e.actorId === actor.id,
      };
    });
  }
}
