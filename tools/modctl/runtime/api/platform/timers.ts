import { HttpException, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Clock } from './clock';
import { fxOf } from './fx';
import { AppRegistry } from './registry';
import { parseIsoDuration } from './runtime';
import { TX_OPTS, withTxRetry } from './tx';
import { SYSTEM_ACTOR } from './types';
import { WorkflowEngine } from './workflow';

/**
 * Fires `timeout` transitions as the system actor: every tick, for each
 * declared timeout, rows still in a `from` state whose `since` timestamp is
 * older than `after` are moved — one transaction per row. A row that moved
 * meanwhile (409) or whose pre-rules refuse is skipped and retried next tick.
 *
 *   APP_TIMERS=off            disable
 *   APP_TIMER_INTERVAL_MS     tick interval (default 60 000)
 */
@Injectable()
export class TimersService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('Timers');
  private handle?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    private prisma: PrismaService,
    private registry: AppRegistry,
    private engine: WorkflowEngine,
    private clock: Clock,
  ) {}

  onApplicationBootstrap(): void {
    const every = Number(process.env.APP_TIMER_INTERVAL_MS ?? 60_000);
    if (process.env.APP_TIMERS === 'off' || !(every > 0)) return;
    this.handle = setInterval(() => {
      this.tick().catch((err) => this.log.error(err));
    }, every);
  }

  onModuleDestroy(): void {
    if (this.handle) clearInterval(this.handle);
  }

  private settingMs(name: string): number {
    return parseIsoDuration(String(this.registry.settings[name]));
  }


  async tick(asOf: Date = this.clock.now()): Promise<{ fired: number; skipped: number; failed: number }> {
    const stats = { fired: 0, skipped: 0, failed: 0 };
    if (this.running) return stats;
    this.running = true;
    try {
      for (const wf of this.registry.workflows.values()) {
        const meta = this.registry.entity(wf.entity);
        for (const to of wf.timeouts) {
          const after = to.afterMs ?? this.settingMs(to.setting!);
          // due once since + after has passed: since ≤ now − after (calendar months taken off on the calendar)
          const cutoff = new Date(asOf.getTime() - after);
          if (to.afterMonths) cutoff.setUTCMonth(cutoff.getUTCMonth() - to.afterMonths);
          const due: { id: string }[] = await (this.prisma as any)[meta.delegate].findMany({
            // L12: the timer's own condition may name the moment ($now, $today …), filled in as of this tick
            where: { AND: [{ [wf.field ?? 'state']: { in: to.from } }, { [to.since]: { lte: cutoff } }, to.where ? fxOf(this.registry, { now: () => asOf }).resolve(to.where) : {}] },
            select: { id: true },
            orderBy: [{ [to.since]: 'asc' }, { id: 'asc' }],
            take: 100,
          });
          for (const { id } of due) {
            try {
              await withTxRetry(() =>
                this.prisma.$transaction(
                  (tx) =>
                    this.engine.applyInTx(tx, wf, id, to.action, SYSTEM_ACTOR, {
                      depth: 0,
                      via: `timer:${wf.name}.${to.action}`,
                      cause: `${wf.name}.${to.action}:${id}`,
                    }),
                  TX_OPTS,
                ),
              );
              stats.fired++;
            } catch (err) {
              if (err instanceof HttpException) stats.skipped++;
              else {
                stats.failed++;
                this.log.error(`${wf.name}.${to.action} on ${id}: ${(err as Error).message}`);
              }
            }
          }
        }
      }
    } finally {
      this.running = false;
    }
    return stats;
  }
}
