/**
 * P2: background jobs (`kind: "job"`): work too long for one request. A job is queued (an `enqueue` step, inside the
 * write that asks for it, or `POST /jobs/<name>`), claimed by one worker (an atomic update), and walks its rows in
 * id order a batch at a time, each batch its own transaction — a failure keeps what earlier batches did, and the job
 * says why it stopped. Its progress (done of total) can be read while it runs.
 *
 *   POST /jobs/:name { …input }   start one (the job's roles)
 *   GET  /jobs/:id                its status and progress (whoever started it, or an admin)
 *   GET  /jobs                    the caller's latest jobs
 */
import { BadRequestException, Body, Controller, ForbiddenException, Get, HttpCode, Injectable, Logger, NotFoundException, OnApplicationBootstrap, OnModuleDestroy, Param, Post } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../../../common/decorators/current-user.decorator';
import { PrismaService } from '../../../prisma/prisma.service';
import { Clock } from '../../clock';
import { badInput } from '../../errors';
import { AppRegistry } from '../../registry';
import { Runtime } from '../../runtime';
import { TX_OPTS, withTxRetry } from '../../tx';
import { SYSTEM_ACTOR, type Actor, type JobDef, type StepCtx, type Tx } from '../../types';

export type { JobDef } from '../../types';

/** How long one tick may spend on a job before it lets others run (it carries on next tick). */
const SLICE_MS = 8_000;

@Injectable()
export class JobsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('Jobs');
  private handle?: ReturnType<typeof setInterval>;
  private working = false;

  constructor(
    private prisma: PrismaService,
    private registry: AppRegistry,
    private rt: Runtime,
    private clock: Clock,
  ) {
    rt.jobs = this;
    rt.workers.push({ name: 'jobs', run: () => this.work() });
  }

  onApplicationBootstrap(): void {
    const every = Math.min(Number(process.env.APP_TIMER_INTERVAL_MS ?? 60_000), 5_000);
    if (process.env.APP_TIMERS === 'off' || !(every > 0)) return;
    this.handle = setInterval(() => void this.work().catch((err) => this.log.error(err)), every);
  }

  onModuleDestroy(): void {
    if (this.handle) clearInterval(this.handle);
  }

  private def(name: string): JobDef {
    const d = this.registry.jobs.get(name);
    if (!d) throw new NotFoundException({ message: `No job "${name}"`, statusCode: 404 });
    return d;
  }

  /** Queue a job inside the caller's write; returns its id. */
  async enqueue(tx: Tx, actor: Actor, name: string, input: Record<string, unknown> = {}): Promise<string> {
    const d = this.def(name);
    let data = input;
    if (d.input) {
      const parsed = d.input.safeParse(input);
      if (!parsed.success) throw badInput(parsed.error);
      data = parsed.data as Record<string, unknown>;
    }
    const job = await tx.appJob.create({ data: { name, status: 'queued', input: data as never, createdById: actor.system ? null : actor.id, workspaceId: actor.ws ?? null, createdAt: this.clock.now() } });
    return job.id;
  }

  async start(actor: Actor, name: string, input: unknown) {
    const d = this.def(name);
    if (!d.roles.includes(actor.role)) throw new ForbiddenException({ message: 'You are not allowed to start this', statusCode: 403 });
    const id = await withTxRetry(() => this.prisma.$transaction((tx) => this.enqueue(tx as Tx, actor, name, (input ?? {}) as Record<string, unknown>), TX_OPTS));
    void this.work().catch((err) => this.log.error(err));
    return this.status(actor, id);
  }

  async status(actor: Actor, id: string) {
    const j = await this.prisma.appJob.findUnique({ where: { id } });
    if (!j) throw new NotFoundException({ message: 'No such job', statusCode: 404 });
    if (actor.role !== 'ADMIN' && j.createdById !== actor.id) throw new ForbiddenException({ message: 'Not your job', statusCode: 403 });
    // A1: a job of another workspace is not there at all
    if (actor.ws && j.workspaceId && j.workspaceId !== actor.ws) throw new NotFoundException({ message: 'No such job', statusCode: 404 });
    const label = this.registry.jobs.get(j.name)?.label ?? j.name;
    return { id: j.id, name: j.name, label, status: j.status, total: j.total, done: j.done, progress: j.total ? Math.min(1, j.done / j.total) : j.status === 'done' ? 1 : 0, error: j.error, createdAt: j.createdAt, startedAt: j.startedAt, finishedAt: j.finishedAt };
  }

  async mine(actor: Actor) {
    const rows = await this.prisma.appJob.findMany({ where: { ...(actor.role === 'ADMIN' ? {} : { createdById: actor.id }), ...(actor.ws ? { workspaceId: actor.ws } : {}) }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 50, select: { id: true } });
    return { data: await Promise.all(rows.map((r) => this.status(actor.role === 'ADMIN' ? actor : actor, r.id))) };
  }

  /** Run queued (and unfinished) jobs, one at a time, for a slice of time each. */
  async work(): Promise<{ finished: number; failed: number }> {
    // a run already under way is waited for, then what is left is run: whoever asks gets the work done, not skipped
    if (this.inflight) {
      await this.inflight.catch(() => undefined);
      return this.work();
    }
    this.inflight = this.workOnce();
    try {
      return await this.inflight;
    } finally {
      this.inflight = undefined;
    }
  }

  private inflight?: Promise<{ finished: number; failed: number }>;

  private async workOnce(): Promise<{ finished: number; failed: number }> {
    const out = { finished: 0, failed: 0 };
    if (this.working) return out;
    this.working = true;
    const until = Date.now() + SLICE_MS;
    try {
      while (Date.now() < until) {
        const next = await this.prisma.appJob.findFirst({ where: { status: { in: ['queued', 'running'] } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
        if (!next) break;
        // claim it (a queued one); a running one is ours to carry on (one worker per process)
        if (next.status === 'queued') {
          const claimed = await this.prisma.appJob.updateMany({ where: { id: next.id, status: 'queued' }, data: { status: 'running', startedAt: this.clock.now() } });
          if (!claimed.count) continue;
        }
        const r = await this.step(next.id, until);
        if (r === 'done') out.finished++;
        else if (r === 'failed') out.failed++;
        else break;
      }
    } finally {
      this.working = false;
    }
    return out;
  }

  /** Batches of one job until it is done, fails, or the slice runs out. */
  private async step(id: string, until: number): Promise<'done' | 'failed' | 'paused'> {
    const job = await this.prisma.appJob.findUniqueOrThrow({ where: { id } });
    const d = this.registry.jobs.get(job.name);
    if (!d) {
      await this.prisma.appJob.update({ where: { id }, data: { status: 'failed', error: `this app has no job "${job.name}" any more`, finishedAt: this.clock.now() } });
      return 'failed';
    }
    const meta = this.registry.entity(d.entity);
    const db = (tx: unknown) => (tx as any)[meta.delegate];
    // A1: a job started in a workspace acts inside it (what its steps make belongs there) and walks only its rows
    const actor: Actor = job.workspaceId ? { ...SYSTEM_ACTOR, ws: job.workspaceId } : SYSTEM_ACTOR;
    const base = (tx: Tx): StepCtx => ({ tx, rt: this.rt, actor, row: null, input: (job.input ?? {}) as Record<string, unknown>, note: null, depth: 0, cause: `job:${job.name}:${id}`, via: `job:${job.name}` }) as StepCtx;
    const own = await d.where(base(this.prisma as unknown as Tx));
    const where = {
      AND: [
        own,
        ...(job.workspaceId && meta.tenant ? [{ workspaceId: job.workspaceId }] : []),
        ...(job.workspaceId && meta.tenantRoot ? [{ id: job.workspaceId }] : []),
        // P5: what is in the trash is not walked again
        ...(meta.trash ? [{ trashedAt: null }] : []),
      ],
    };
    if (job.total === null) await this.prisma.appJob.update({ where: { id }, data: { total: await db(this.prisma).count({ where }) } });
    let cursor = job.cursor;
    let done = job.done;
    while (Date.now() < until) {
      try {
        const n = await withTxRetry(() =>
          this.prisma.$transaction(async (tx) => {
            const rows: { id: string }[] = await db(tx).findMany({ where: { AND: [where, ...(cursor ? [{ id: { gt: cursor } }] : [])] }, orderBy: { id: 'asc' }, take: d.batch });
            for (const row of rows) await d.run({ ...base(tx as Tx), row });
            if (rows.length) {
              cursor = rows[rows.length - 1].id;
              done += rows.length;
              await tx.appJob.update({ where: { id }, data: { cursor, done } });
            }
            return rows.length;
          }, TX_OPTS),
        );
        if (n < d.batch) {
          await this.prisma.appJob.update({ where: { id }, data: { status: 'done', finishedAt: this.clock.now() } });
          return 'done';
        }
      } catch (err) {
        await this.prisma.appJob.update({ where: { id }, data: { status: 'failed', error: String((err as Error).message ?? err).slice(0, 4000), finishedAt: this.clock.now() } });
        this.log.error(`${job.name} (${id}): ${(err as Error).message}`);
        return 'failed';
      }
    }
    return 'paused';
  }
}

@Controller('jobs')
export class JobsController {
  constructor(private jobs: JobsService) {}

  @Get()
  mine(@CurrentUser() user: AuthUser) {
    return this.jobs.mine(user);
  }

  @Get(':id')
  status(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobs.status(user, id);
  }

  @Post(':name')
  @HttpCode(202)
  start(@CurrentUser() user: AuthUser, @Param('name') name: string, @Body() body: unknown) {
    if (body !== undefined && (typeof body !== 'object' || Array.isArray(body))) throw new BadRequestException({ message: 'a job takes an object of inputs', statusCode: 400 });
    return this.jobs.start(user, name, body);
  }
}
