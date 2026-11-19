import { Body, Controller, Get, HttpCode, NotFoundException, Param, Post } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Clock } from './clock';
import { SessionCheckInterceptor } from './context';
import { DispatchEngine } from './dispatch';
import { Runtime } from './runtime';
import { TimersService } from './timers';
import { Values } from './values';
import { WriteGateway } from './write';

/**
 * Deterministic time for tests and seeded history. Mounted always, answers
 * 404 unless APP_TEST_HOOKS=true, and is ADMIN-only even then.
 */
@Controller('platform/test')
export class TestHooksController {
  constructor(
    private clock: Clock,
    private timers: TimersService,
    private dispatch: DispatchEngine,
    private prisma: PrismaService,
    private write: WriteGateway,
    private sessions: SessionCheckInterceptor,
    private rt: Runtime,
    private values: Values,
  ) {}

  /**
   * Everything the server does by itself, once, as of the clock (or `asOf`): timers, then schedules (T1), the Outbox
   * (P1) and background jobs (P2). Tests use it instead of waiting for ticks.
   */
  @Roles('ADMIN')
  @Post('work')
  @HttpCode(200)
  async work(@Body() body: { asOf?: string }) {
    this.guard();
    const asOf = body?.asOf ? new Date(body.asOf) : this.clock.now();
    const out: Record<string, unknown> = { timers: await this.timers.tick(asOf) };
    for (const w of this.rt.workers) out[w.name] = await w.run(asOf);
    return out;
  }

  /** D13: kept values and rollups worked out again for every row (what the start of the app does). */
  @Roles('ADMIN')
  @Post('derive')
  @HttpCode(200)
  derive() {
    this.guard();
    return this.values.backfill();
  }

  private guard(): void {
    if (process.env.APP_TEST_HOOKS !== 'true') throw new NotFoundException();
  }

  /** Probe for tools: 404 unless hooks are on. Public, since behind auth every probe reads 401. */
  @Public()
  @Get('status')
  status() {
    this.guard();
    return { hooks: true };
  }

  @Roles('ADMIN')
  @Get('clock')
  getClock() {
    this.guard();
    return { now: this.clock.now().toISOString(), offsetMs: this.clock.offset };
  }

  @Roles('ADMIN')
  @Post('clock')
  @HttpCode(200)
  setClock(@Body() body: { offsetMs?: number; at?: string }) {
    this.guard();
    if (body?.at) this.clock.setOffset(new Date(body.at).getTime() - Date.now());
    else this.clock.setOffset(Number(body?.offsetMs ?? 0));
    return { now: this.clock.now().toISOString(), offsetMs: this.clock.offset };
  }

  @Roles('ADMIN')
  @Post('timers/run')
  @HttpCode(200)
  async runTimers(@Body() body: { asOf?: string }) {
    this.guard();
    const asOf = body?.asOf ? new Date(body.asOf) : this.clock.now();
    return { ...(await this.timers.tick(asOf)), dispatch: await this.dispatch.tick(asOf) };
  }

  /** S21 tests: an account's state changed behind its session's back (until user admin exists, A9). */
  @Roles('ADMIN')
  @Post('users/:email')
  @HttpCode(200)
  async setUser(@Param('email') email: string, @Body() body: { isActive?: boolean; role?: string; verified?: boolean }) {
    this.guard();
    const data: Record<string, unknown> = {};
    if (typeof body?.isActive === 'boolean') data.isActive = body.isActive;
    if (typeof body?.role === 'string' && body.role) data.role = body.role;
    const u = await this.prisma.user.update({ where: { email }, data: data as never, select: { id: true, role: true, isActive: true } });
    // a sign-up whose role confirms its email, confirmed as if the link had been followed (only apps with accounts keep it)
    const accounts = (this.prisma as unknown as { appAccount?: { upsert(a: unknown): Promise<unknown> } }).appAccount;
    if (body?.verified && accounts) await accounts.upsert({ where: { userId: u.id }, create: { userId: u.id, emailVerifiedAt: new Date() }, update: { emailVerifiedAt: new Date() } });
    this.sessions.forget(u.id);
    return u;
  }

  /** What the write gateway logged in APP_RULES=warn mode (the sweep of older apps). */
  @Roles('ADMIN')
  @Get('rules/warnings')
  ruleWarnings() {
    this.guard();
    return { mode: this.write.mode, warnings: this.write.warnings.slice(-200) };
  }

  /** Run-once markers (e.g. "seed scenarios already replayed into this database"). */
  @Roles('ADMIN')
  @Get('marker/:name')
  async getMarker(@Param('name') name: string) {
    this.guard();
    const row = await this.prisma.appSequence.findUnique({ where: { name: `marker:${name}` } });
    return { name, set: !!row, at: row?.updatedAt ?? null };
  }

  @Roles('ADMIN')
  @Post('marker/:name')
  @HttpCode(200)
  async setMarker(@Param('name') name: string) {
    this.guard();
    await this.prisma.appSequence.upsert({ where: { name: `marker:${name}` }, create: { name: `marker:${name}`, value: 1 }, update: { value: { increment: 1 } } });
    return { name, set: true };
  }
}
