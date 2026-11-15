import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { badInput } from './errors';
import { PrismaService } from '../prisma/prisma.service';
import { AppRegistry } from './registry';
import { Runtime } from './runtime';
import { ScopeService } from './scope';
import { TX_OPTS, withTxRetry } from './tx';
import type { Actor, StepCtx } from './types';


/**
 * Procedures — named actions that are not a single state change: request a
 * return, pay, receive stock, write a review. Row procedures act on one
 * record (ownership-checked, `when` state-gated); collection procedures don't.
 * One transaction; a charge decline returns normally so its FAILED state commits.
 */
@Injectable()
export class ProcedureEngine {
  constructor(
    private prisma: PrismaService,
    private rt: Runtime,
    private registry: AppRegistry,
    private scope: ScopeService,
  ) {}

  async run(name: string, entity: string | null, id: string | null, actor: Actor, body: unknown, opts: { key?: string } = {}): Promise<Record<string, unknown>> {
    const p = this.registry.procedures.get(name);
    if (!p || (p.entity ?? null) !== entity) throw new NotFoundException({ message: `No action "${name}"`, statusCode: 404 });
    if (!p.roles.includes(actor.role)) throw new ForbiddenException({ message: 'You are not allowed to do that', statusCode: 403 });
    // L9: an idempotent action answers a key it has seen with its first answer
    const idemKey = p.idempotent && typeof opts.key === 'string' && opts.key.trim() ? opts.key.trim().slice(0, 191) : undefined;
    const idem = idemKey ? this.rt.idempotency : undefined;
    const scoped = `${p.name}${id ? `:${id}` : ''}`;
    return withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
        if (idem && idemKey) {
          const before = await idem.find(tx, actor.id, scoped, idemKey);
          if (before) return { ...(before as Record<string, unknown>), replay: true };
          await idem.claim(tx, actor.id, scoped, idemKey);
        }
        let row: any = null;
        if (p.entity) {
          const meta = this.registry.entity(p.entity);
          row = await (tx as any)[meta.delegate].findUnique({ where: { id } });
          if (!row) throw new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
          await this.scope.assertCanSee(tx, meta, row, actor);
          if (p.when && !p.when.includes(row.state)) {
            throw new ConflictException({
              message: `"${p.label}" isn't available while this ${meta.name.toLowerCase()} is ${String(row.state).toLowerCase().replace(/_/g, ' ')}`,
              statusCode: 409,
            });
          }
        }
        let input: Record<string, unknown> = {};
        if (p.input) {
          const parsed = p.input.safeParse(body ?? {});
          if (!parsed.success) throw badInput(parsed.error);
          input = parsed.data as Record<string, unknown>;
        }
        const cause = `${p.name}${id ? `:${id}` : ''}`;
        // the subject's own rules wait for the whole procedure (two `set` steps may pass through a state no rule allows)
        const key = p.entity && row ? `${p.entity}:${row.id}` : undefined;
        const ctx: StepCtx = { tx, rt: this.rt, actor, row, input, note: null, depth: 0, cause, ...(key ? { chain: new Set([key]) } : {}) };
        await p.pre?.(ctx);
        const result = await p.run(ctx);
        if (p.entity && row) {
          const meta = this.registry.entity(p.entity);
          const after = await (tx as any)[meta.delegate].findUnique({ where: { id: row.id } });
          // the procedure may have deleted its subject: nothing left to judge
          if (after) await this.rt.write.transitioned(tx, { actor, depth: 0, cause }, p.entity, row, after);
        }
        const answer = { ok: true, ...(result ?? {}) };
        if (idem && idemKey) await idem.save(tx, actor.id, scoped, idemKey, answer);
        return answer;
      }, TX_OPTS),
    );
  }
}
