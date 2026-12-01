/**
 * How many build workers run (Phase 3, deploy/aws): the core sets the ECS service's count from the queue, every 30 s.
 *
 *   wanted = ceil((queued + running jobs) / STUDIO_JOBS_PER_WORKER), at most STUDIO_MAX_WORKERS
 *
 * More are started at once; fewer only after STUDIO_SCALE_DOWN_MS of fewer being wanted (a worker that just finished
 * is often the one the next job lands on, and a task takes ~30–60 s to start). Nothing is queued or running → 0 workers,
 * nothing billed. Only with STUDIO_SCALER=ecs (and the core's instance role, deploy/aws/main.tf); otherwise this does nothing.
 */
import { DescribeServicesCommand, ECSClient, UpdateServiceCommand } from '@aws-sdk/client-ecs';
import { Injectable, Logger, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

const EVERY_MS = 30_000;

/** The count to ask for, given what is waiting and running now and what was asked before (exported: the decision is tested alone). */
export function wantedWorkers(o: { active: number; perWorker: number; max: number; current: number; lowSince: number | null; now: number; downAfterMs: number }): { count: number; lowSince: number | null } {
  const need = Math.min(o.max, Math.ceil(o.active / Math.max(1, o.perWorker)));
  if (need >= o.current) return { count: need, lowSince: null };
  // fewer wanted: wait before taking any away
  const since = o.lowSince ?? o.now;
  return o.now - since >= o.downAfterMs ? { count: need, lowSince: null } : { count: o.current, lowSince: since };
}

@Injectable()
export class WorkerScaler implements OnModuleInit, OnApplicationShutdown {
  private log = new Logger('WorkerScaler');
  private timer?: NodeJS.Timeout;
  private lowSince: number | null = null;
  private ecs?: ECSClient;
  private readonly cluster = process.env.STUDIO_ECS_CLUSTER ?? 'studio';
  private readonly service = process.env.STUDIO_ECS_SERVICE ?? 'studio-worker';

  constructor(private prisma: PrismaService) {}

  onModuleInit() {
    if (process.env.STUDIO_SCALER !== 'ecs' || process.env.STUDIO_ROLE === 'worker') return;
    this.ecs = new ECSClient({ region: process.env.STUDIO_ECS_REGION ?? process.env.AWS_REGION ?? 'ap-south-1' });
    this.timer = setInterval(() => void this.tick(), EVERY_MS);
    void this.tick();
    this.log.log(`scaling ${this.cluster}/${this.service} from the job queue`);
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
  }

  private async tick() {
    if (!this.ecs) return;
    try {
      const active = await this.prisma.buildJob.count({ where: { status: { in: ['QUEUED', 'RUNNING'] } } });
      const svc = (await this.ecs.send(new DescribeServicesCommand({ cluster: this.cluster, services: [this.service] }))).services?.[0];
      if (!svc) return this.log.warn(`no ECS service ${this.cluster}/${this.service}`);
      const current = svc.desiredCount ?? 0;
      const next = wantedWorkers({
        active,
        perWorker: Number(process.env.STUDIO_JOBS_PER_WORKER) || 1,
        max: Number(process.env.STUDIO_MAX_WORKERS) || 10,
        current,
        lowSince: this.lowSince,
        now: Date.now(),
        downAfterMs: Number(process.env.STUDIO_SCALE_DOWN_MS) || 5 * 60_000,
      });
      this.lowSince = next.lowSince;
      if (next.count !== current) {
        await this.ecs.send(new UpdateServiceCommand({ cluster: this.cluster, service: this.service, desiredCount: next.count }));
        this.log.log(`workers ${current} → ${next.count} (${active} job(s) queued or running)`);
      }
    } catch (e) {
      this.log.warn(`scaling failed: ${(e as Error).message}`);
    }
  }
}
