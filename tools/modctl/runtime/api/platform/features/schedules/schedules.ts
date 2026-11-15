/**
 * T1: steps the app runs by itself on a timetable (`kind: "schedule"`), as the system, in the app's time zone. Each tick
 * a schedule's latest due time is claimed by inserting its run (a unique key), so it runs once however many servers
 * there are; a due time missed while the app was down runs on the next tick (the latest one only). The first time the
 * app sees a schedule it only notes the current due time: nothing that was due before the schedule existed runs.
 *
 *   APP_TIMERS=off  no ticking (tests run it through POST /platform/test/work)
 */
import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { Clock } from '../../clock';
import { lastDue } from '../../every';
import { AppRegistry } from '../../registry';
import { Runtime } from '../../runtime';
import { TX_OPTS, withTxRetry } from '../../tx';
import { SYSTEM_ACTOR, type StepCtx } from '../../types';

export type { ScheduleDef } from '../../types';

@Injectable()
export class ScheduleService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('Schedules');
  private handle?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    private prisma: PrismaService,
    private registry: AppRegistry,
    private rt: Runtime,
    private clock: Clock,
  ) {
    rt.workers.push({ name: 'schedules', run: (asOf) => this.tick(asOf) });
  }

  onApplicationBootstrap(): void {
    const every = Number(process.env.APP_TIMER_INTERVAL_MS ?? 60_000);
    if (process.env.APP_TIMERS === 'off' || !(every > 0)) return;
    this.handle = setInterval(() => void this.tick().catch((err) => this.log.error(err)), every);
  }

  onModuleDestroy(): void {
    if (this.handle) clearInterval(this.handle);
  }

  async tick(asOf: Date = this.clock.now()): Promise<{ ran: string[]; skipped: string[]; failed: string[] }> {
    const out = { ran: [] as string[], skipped: [] as string[], failed: [] as string[] };
    if (this.running) return out;
    this.running = true;
    try {
      for (const s of this.registry.schedules ?? []) {
        const due = lastDue(s.every, asOf, this.registry.timezone);
        if (!due) continue;
        const seen = await this.prisma.appScheduleRun.findFirst({ where: { name: s.name }, select: { id: true } });
        // the first sighting: this due time is the schedule's start, not a missed run
        const status = seen ? 'running' : 'skipped';
        try {
          await this.prisma.appScheduleRun.create({ data: { name: s.name, dueAt: due, status, startedAt: asOf, ...(status === 'skipped' ? { finishedAt: asOf } : {}) } });
        } catch (err) {
          if ((err as { code?: string }).code === 'P2002') continue; // already run (or being run) for this due time
          throw err;
        }
        if (status === 'skipped') {
          out.skipped.push(s.name);
          continue;
        }
        try {
          await withTxRetry(() =>
            this.prisma.$transaction(async (tx) => {
              const ctx = { tx, rt: this.rt, actor: SYSTEM_ACTOR, row: null, input: {}, note: null, depth: 0, cause: `schedule:${s.name}:${due.toISOString()}`, via: `schedule:${s.name}` } as StepCtx;
              await s.run(ctx);
            }, TX_OPTS),
          );
          await this.prisma.appScheduleRun.update({ where: { name_dueAt: { name: s.name, dueAt: due } }, data: { status: 'done', finishedAt: this.clock.now() } });
          out.ran.push(s.name);
        } catch (err) {
          await this.prisma.appScheduleRun.update({ where: { name_dueAt: { name: s.name, dueAt: due } }, data: { status: 'failed', error: String((err as Error).message ?? err).slice(0, 4000), finishedAt: this.clock.now() } });
          this.log.error(`${s.name} (${due.toISOString()}): ${(err as Error).message}`);
          out.failed.push(s.name);
        }
      }
    } finally {
      this.running = false;
    }
    return out;
  }
}
