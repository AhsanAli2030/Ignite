import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AppRegistry } from './registry';
import { Runtime } from './runtime';
import { ScopeService } from './scope';
import { TX_OPTS, withTxRetry } from './tx';
import type { Actor, StepCtx } from './types';

function zodMessage(err: unknown): string {
  const issues = (err as { issues?: { path: PropertyKey[]; message: string }[] })?.issues;
  if (!issues?.length) return 'Invalid input';
  // every input's checks are worded as sentences that name the field (zod.ts), so they read as they are
  return [...new Set(issues.map((i) => i.message))].join(' · ');
}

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

  async run(name: string, entity: string | null, id: string | null, actor: Actor, body: unknown): Promise<Record<string, unknown>> {
    const p = this.registry.procedures.get(name);
    if (!p || (p.entity ?? null) !== entity) throw new NotFoundException({ message: `No action "${name}"`, statusCode: 404 });
    if (!p.roles.includes(actor.role)) throw new ForbiddenException({ message: 'You are not allowed to do that', statusCode: 403 });
    return withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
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
          if (!parsed.success) throw new BadRequestException({ message: zodMessage(parsed.error), statusCode: 400 });
          input = parsed.data as Record<string, unknown>;
        }
        const ctx: StepCtx = { tx, rt: this.rt, actor, row, input, note: null, depth: 0, cause: `${p.name}${id ? `:${id}` : ''}` };
        await p.pre?.(ctx);
        const result = await p.run(ctx);
        return { ok: true, ...(result ?? {}) };
      }, TX_OPTS),
    );
  }
}
