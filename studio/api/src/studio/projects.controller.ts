import { Body, Controller, Get, HttpCode, HttpException, HttpStatus, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';
import { InterviewError, InterviewService } from './interview.service';
import { claudeProblem } from './paths';
import { JobsService } from './jobs/jobs.service';
import { PreviewService } from './preview.service';
import { FIRST_QUESTION, ProjectsService } from './projects.service';
import { SpecService } from './spec.service';
import { openSse } from './sse';

/** /apis/v1/studio/projects — projects, the interview, briefs, builds, spec and preview of each. */
@Controller('studio/projects')
export class ProjectsController {
  constructor(
    private readonly projects: ProjectsService,
    private readonly interview: InterviewService,
    private readonly jobs: JobsService,
    private readonly spec: SpecService,
    private readonly preview: PreviewService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.projects.list(user);
  }

  /** One line in, a project out — with the interview's first question already asked. */
  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    const p = await this.projects.create(user, typeof body?.line === 'string' ? body.line : '');
    let asked = false;
    if (this.interview.ready()) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 90_000);
      try {
        await this.interview.turn(p, () => undefined, ctrl.signal);
        asked = true;
      } catch {
        /* fall back to the fixed first question */
      } finally {
        clearTimeout(timer);
      }
    }
    if (!asked) await this.projects.addMessage(p.id, { role: 'STUDIO', ...FIRST_QUESTION });
    return this.projects.get(user, p.slug);
  }

  @Get(':slug')
  get(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.projects.get(user, slug);
  }

  @Patch(':slug')
  patch(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body() body: Record<string, unknown>) {
    return this.projects.patch(user, slug, body ?? {});
  }

  @Get(':slug/messages')
  messages(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.projects.messages(user, slug);
  }

  /** One interview turn, streamed as server-sent InterviewEvents. */
  @Post(':slug/messages')
  async answer(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body() body: Record<string, unknown>, @Req() req: Request, @Res() res: Response) {
    const p = await this.projects.find(user, slug);
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!text) throw new HttpException('Write an answer first', HttpStatus.BAD_REQUEST);
    if (!this.interview.ready()) throw new HttpException(claudeProblem() ?? 'Claude isn’t available', HttpStatus.SERVICE_UNAVAILABLE);
    await this.projects.addMessage(p.id, { role: 'PERSON', text: text.slice(0, 8000) });
    const sse = openSse(res);
    const ctrl = new AbortController();
    sse.onClose(() => ctrl.abort());
    try {
      await this.interview.turn(p, (e) => sse.send(e), ctrl.signal);
    } catch (e) {
      sse.send({ type: 'error', message: e instanceof InterviewError ? e.message : 'The interview stopped unexpectedly. Send your answer again.' });
    } finally {
      sse.end();
    }
    void req;
  }

  @Get(':slug/brief')
  brief(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Query('version') version?: string) {
    return this.projects.briefView(user, slug, version ? Number(version) : undefined);
  }

  @Patch(':slug/brief')
  patchBrief(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body() body: Record<string, unknown>) {
    return this.projects.patchBrief(user, slug, body ?? {});
  }

  /** Freezes the brief and queues a build of it. */
  @Post(':slug/brief/approve')
  approve(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.jobs.approve(user, slug);
  }

  @Get(':slug/jobs')
  jobsOf(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.jobs.list(user, slug);
  }

  @Get(':slug/spec')
  specTree(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.spec.tree(user, slug);
  }

  @Get(':slug/spec/file')
  specFile(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Query('path') file?: string) {
    return this.spec.file(user, slug, file);
  }

  /** Restarts the last passed build's app if it was stopped. */
  @Post(':slug/preview/wake')
  @HttpCode(200)
  async wake(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    const p = await this.projects.find(user, slug);
    if (!(await this.projects.view(p)).preview) throw new HttpException('Nothing has been built yet', HttpStatus.BAD_REQUEST);
    const r = await this.preview.wake(p.id, p.slug);
    if (!r.ok) throw new HttpException(`The preview didn’t start. ${r.logTail.split('\n').filter(Boolean).slice(-2).join(' ')}`.trim(), HttpStatus.BAD_GATEWAY);
    return this.projects.get(user, slug);
  }
}
