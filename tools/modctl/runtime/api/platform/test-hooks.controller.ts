import { Body, Controller, Get, HttpCode, NotFoundException, Param, Post } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Clock } from './clock';
import { DispatchEngine } from './dispatch';
import { TimersService } from './timers';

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
  ) {}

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
