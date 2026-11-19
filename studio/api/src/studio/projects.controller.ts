import { Body, Controller, Delete, Get, HttpCode, HttpException, HttpStatus, Logger, NotFoundException, Param, Patch, Post, Query, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { createReadStream, existsSync } from 'node:fs';
import type { Project as ProjectRow } from '../prisma/client';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';
import { InterviewError, InterviewService } from './interview.service';
import { claudeProblem } from './paths';
import { JobsService } from './jobs/jobs.service';
import { PreviewService } from './preview.service';
import { ProjectsService } from './projects.service';
import { answersBodySchema } from './shared';
import { SITE_FIRST_QUESTION, SiteInterviewService } from './site/site-interview.service';
import { SiteService } from './site/site.service';
import { checkSiteUrl } from './site/source-url';
import { SpecService } from './spec.service';
import { openSse } from './sse';
import { UsageService } from './usage.service';

/** /apis/v1/studio/projects — projects, the interview, briefs, builds, spec and preview of each. */
@Controller('studio/projects')
export class ProjectsController {
  private readonly log = new Logger('Projects');

  constructor(
    private readonly projects: ProjectsService,
    private readonly interview: InterviewService,
    private readonly jobs: JobsService,
    private readonly spec: SpecService,
    private readonly preview: PreviewService,
    private readonly usage: UsageService,
    private readonly sites: SiteService,
    private readonly siteInterview: SiteInterviewService,
  ) {}

  /** A website's own routes answer only for a website. */
  private async site(user: AuthUser, slug: string) {
    const p = await this.projects.find(user, slug);
    if (p.kind !== 'SITE') throw new NotFoundException('This project isn’t a website');
    return p;
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.projects.list(user);
  }

  /**
   * One line in, a project out. It returns at once with `thinking: true`; the interview's opening
   * question is written in the background, and the interview page waits for it.
   */
  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    if (body?.kind === 'SITE' && body?.source && typeof body.source === 'object') {
      const source = body.source as { url?: unknown; request?: unknown; permission?: unknown };
      const url = await checkSiteUrl(source.url);
      if (source.permission !== true) throw new HttpException('Confirm that you own this site or have permission to use its content', HttpStatus.BAD_REQUEST);
      const request = typeof source.request === 'string' ? source.request.trim().slice(0, 4000) : '';
      const site = await this.projects.createFromUrl(user, url, request, body.depth);
      await this.jobs.startExplore(site, { url: url.toString(), request });
      return this.projects.get(user, site.slug);
    }
    const kind = body?.kind === 'SITE' ? 'SITE' : 'APP';
    // an app's interview reads the whole description: no depth to pick (a website keeps its own)
    const p = await this.projects.create(user, typeof body?.line === 'string' ? body.line : '', kind === 'SITE' ? body?.depth : undefined, kind);
    if (kind === 'APP' && body?.interview === false) {
      // a brief supplied directly (the bench): no interview to run
      await this.projects.addMessage(p.id, { role: 'STUDIO', text: 'Brief supplied directly.', form: { kind: 'done', summary: '', decided: [] } });
      return this.projects.get(user, p.slug);
    }
    this.projects.thinking.add(p.slug);
    void this.openInterview(p);
    return this.projects.get(user, p.slug);
  }

  /**
   * An app: Studio reads the description and writes the brief, then shows one form of questions or finishes. A
   * website: the opening question with Claude, or the fixed one when Claude can't answer in time.
   */
  private async openInterview(p: ProjectRow) {
    if (p.kind !== 'SITE') {
      try {
        await this.interview.run(p);
        await this.lookAfter(p);
      } catch (e) {
        // the page shows the stalled interview with the reason and a Try again
        this.log.warn(`the interview for ${p.slug} stalled: ${(e as Error).message}`);
      } finally {
        this.projects.thinking.delete(p.slug);
      }
      return;
    }
    try {
      if (this.interview.ready()) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 90_000);
        try {
          await this.siteInterview.turn(p, () => undefined, ctrl.signal);
          return;
        } catch {
          /* fall back to the fixed first question */
        } finally {
          clearTimeout(timer);
        }
      }
      await this.projects.addMessage(p.id, { role: 'STUDIO', ...SITE_FIRST_QUESTION });
    } catch (e) {
      this.log.warn(`could not open the interview for ${p.slug}: ${(e as Error).message}`);
    } finally {
      this.projects.thinking.delete(p.slug);
    }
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

  /** One website interview turn, streamed as server-sent InterviewEvents. An app answers its form at :slug/answers. */
  @Post(':slug/messages')
  async answer(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body() body: Record<string, unknown>, @Req() req: Request, @Res() res: Response) {
    const p = await this.projects.find(user, slug);
    if (p.kind !== 'SITE') throw new HttpException('This interview takes its answers as one form', HttpStatus.BAD_REQUEST);
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!text) throw new HttpException('Write an answer first', HttpStatus.BAD_REQUEST);
    if (!this.interview.ready()) throw new HttpException(claudeProblem() ?? 'Claude isn’t available', HttpStatus.SERVICE_UNAVAILABLE);
    await this.projects.answer(p.id, text.slice(0, 8000));
    const sse = openSse(res);
    const ctrl = new AbortController();
    sse.onClose(() => ctrl.abort());
    try {
      await this.siteInterview.turn(p, (e) => sse.send(e), ctrl.signal);
    } catch (e) {
      sse.send({ type: 'error', message: e instanceof InterviewError ? e.message : 'The interview stopped unexpectedly. Send your answer again.' });
    } finally {
      sse.end();
    }
    void req;
  }

  /**
   * An app interview, live: what the current run has shown so far (a page that opens or reloads mid-run catches up),
   * then each event as it comes, as server-sent InterviewEvents. Ends with the round's form, the end of the interview
   * or a failure; at once when nothing is running.
   */
  @Get(':slug/interview/events')
  async interviewEvents(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Res() res: Response) {
    const p = await this.projects.find(user, slug);
    const sse = openSse(res);
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      follow.stop();
      sse.end();
    };
    const follow = this.interview.follow(p.slug, (e) => {
      sse.send(e);
      if (e.type === 'questions' || e.type === 'interview.done' || e.type === 'error') setImmediate(end);
    });
    if (follow.ended || !this.projects.thinking.has(p.slug)) setImmediate(end);
    sse.onClose(end);
  }

  /**
   * The answers to an app interview's round, all at once. Studio records them in the background and either asks one
   * more round or finishes; the page follows it live at :slug/interview/events (closing the page doesn't stop it).
   */
  @Post(':slug/answers')
  @HttpCode(200)
  async answers(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body() body: Record<string, unknown>) {
    const p = await this.projects.find(user, slug);
    if (p.kind === 'SITE') throw new HttpException('A website’s interview takes one answer at a time', HttpStatus.BAD_REQUEST);
    const parsed = answersBodySchema.safeParse(body ?? {});
    if (!parsed.success) throw new HttpException('Those answers don’t fit the questions', HttpStatus.BAD_REQUEST);
    if (this.projects.thinking.has(p.slug)) throw new HttpException('Studio is already working on this brief', HttpStatus.CONFLICT);
    if (!this.interview.ready()) throw new HttpException(claudeProblem() ?? 'Claude isn’t available', HttpStatus.SERVICE_UNAVAILABLE);
    await this.projects.addAnswers(p.id, parsed.data);
    this.projects.thinking.add(p.slug);
    void this.interview.run(p)
      .then(() => this.lookAfter(p))
      .catch((e) => this.log.warn(`the interview for ${p.slug} stalled after the answers: ${(e as Error).message}`))
      .finally(() => this.projects.thinking.delete(p.slug));
    return this.projects.get(user, slug);
  }

  /**
   * Runs an app interview's pending step again: reading the description or recording answers after a failed run, or
   * wrapping up an older one-question-at-a-time interview into a finished brief. Runs in the background.
   */
  @Post(':slug/interview/retry')
  @HttpCode(200)
  async retryInterview(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    const p = await this.projects.find(user, slug);
    if (p.kind === 'SITE') throw new NotFoundException('This project isn’t an app');
    if (this.projects.thinking.has(p.slug)) throw new HttpException('Studio is already working on this brief', HttpStatus.CONFLICT);
    if (!this.interview.ready()) throw new HttpException(claudeProblem() ?? 'Claude isn’t available', HttpStatus.SERVICE_UNAVAILABLE);
    const state = await this.projects.interviewState(p);
    if (state !== 'stalled' && state !== 'legacy') throw new HttpException('Nothing is waiting to be retried', HttpStatus.CONFLICT);
    this.projects.thinking.add(p.slug);
    void this.openInterview(p);
    return this.projects.get(user, slug);
  }

  @Get(':slug/brief')
  async brief(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Query('version') version?: string) {
    const p = await this.projects.find(user, slug);
    if (p.kind === 'SITE') return this.sites.briefView(p, version ? Number(version) : undefined);
    return this.projects.briefView(user, slug, version ? Number(version) : undefined);
  }

  @Patch(':slug/brief')
  async patchBrief(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body() body: Record<string, unknown>) {
    const p = await this.projects.find(user, slug);
    if (p.kind === 'SITE') return this.sites.patchBrief(p, body ?? {});
    const saved = await this.projects.patchBrief(user, slug, body ?? {});
    // an edit that changes what the look is made from gets the look made again (an unchanged one is kept)
    if (await this.projects.interviewState(p) === 'done') void this.jobs.prepareLook(p).catch((e) => this.log.warn(`look for ${p.slug}: ${(e as Error).message}`));
    return saved;
  }

  /**
   * After every interview run that leaves a Brief (questions on screen, or done): the look and the demo data are made for
   * it now, while the person answers, so Approve finds them ready; what the answers change is made again afterwards.
   */
  private async lookAfter(p: ProjectRow) {
    if (!['asking', 'done'].includes((await this.projects.interviewState(p)) ?? '')) return;
    await this.jobs.prepareLook(p).catch((e) => this.log.warn(`look for ${p.slug}: ${(e as Error).message}`));
  }

  /* ---------- websites ---------- */

  /** The website's plan and look (null before the Plan stage), its pages for the preview and its uploads. */
  @Get(':slug/site')
  async siteView(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.sites.view(await this.site(user, slug));
  }

  /** Explores the site again, with a new address or prompt. */
  @Post(':slug/explore')
  async explore(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body() body: Record<string, unknown>) {
    return this.jobs.exploreAgain(user, await this.site(user, slug), body ?? {});
  }

  /** Drops the URL and opens the interview: for a site Studio couldn't read. */
  @Post(':slug/interview')
  @HttpCode(200)
  async useInterview(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    const p = await this.site(user, slug);
    await this.jobs.assertNotRunning(p.id);
    await this.sites.dropSource(p);
    this.projects.thinking.add(p.slug);
    void this.openInterview(p);
    return this.projects.get(user, slug);
  }

  /** Uploads a logo or photo. The hard limit here only cuts off a runaway body: the service refuses over 8 MB in words. */
  @Post(':slug/site/assets')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 16 * 1024 * 1024, files: 1 } }))
  async addAsset(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @UploadedFile() file: { originalname: string; size: number; buffer: Buffer } | undefined, @Body() body: Record<string, unknown>) {
    return this.sites.addAsset(await this.site(user, slug), file, body ?? {});
  }

  @Patch(':slug/site/assets/:key')
  async patchAsset(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Param('key') key: string, @Body() body: Record<string, unknown>) {
    return this.sites.patchAsset(await this.site(user, slug), key, body ?? {});
  }

  @Delete(':slug/site/assets/:key')
  async removeAsset(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Param('key') key: string) {
    return this.sites.removeAsset(await this.site(user, slug), key);
  }

  /** An upload's file, for Studio's own pages. An SVG can't run anything here: it is sandboxed if opened directly. */
  @Get(':slug/site/assets/:key')
  async assetFile(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Param('key') key: string, @Res() res: Response) {
    const f = this.sites.assetFile(await this.site(user, slug), key);
    res.setHeader('Content-Type', f.type);
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-cache');
    createReadStream(f.abs).pipe(res);
  }

  /** A cinematic site's chosen clip, by its first frame (the clip is prepared while the Plan runs). */
  @Get(':slug/site/videos/:key/poster')
  async videoPoster(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Param('key') key: string, @Res() res: Response) {
    const abs = this.sites.videoPoster(await this.site(user, slug), key);
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-cache');
    createReadStream(abs).pipe(res);
  }

  /** A WebGL site's own 3D models (.glb): the person's products, which the Plan uses first. */
  @Get(':slug/site/own-models')
  async ownModels(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.sites.ownModels(await this.site(user, slug)).map(({ key, label, bytes }) => ({ key, label, bytes }));
  }

  @Post(':slug/site/own-models')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 48 * 1024 * 1024, files: 1 } }))
  async addOwnModel(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @UploadedFile() file: { originalname: string; size: number; buffer: Buffer } | undefined, @Body() body: Record<string, unknown>) {
    return this.sites.addOwnModel(await this.site(user, slug), file, body ?? {});
  }

  @Delete(':slug/site/own-models/:key')
  async removeOwnModel(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Param('key') key: string) {
    return this.sites.removeOwnModel(await this.site(user, slug), key);
  }

  /** A cinematic site's own clips (.mp4 / .mov): the person's real footage, which the Plan offers first. */
  @Get(':slug/site/own-videos')
  async ownVideos(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.sites.ownVideos(await this.site(user, slug)).map(({ key, label, bytes }) => ({ key, label, bytes }));
  }

  @Post(':slug/site/own-videos')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 210 * 1024 * 1024, files: 1 } }))
  async addOwnVideo(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @UploadedFile() file: { originalname: string; size: number; buffer: Buffer } | undefined, @Body() body: Record<string, unknown>) {
    return this.sites.addOwnVideo(await this.site(user, slug), file, body ?? {});
  }

  @Delete(':slug/site/own-videos/:key')
  async removeOwnVideo(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Param('key') key: string) {
    return this.sites.removeOwnVideo(await this.site(user, slug), key);
  }

  /** One of Studio's renders of a chosen model, from a fixed view. */
  @Get(':slug/site/models/:key/views/:view')
  async modelView(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Param('key') key: string, @Param('view') view: string, @Res() res: Response) {
    const abs = this.sites.modelView(await this.site(user, slug), key, view);
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-cache');
    createReadStream(abs).pipe(res);
  }

  /** A WebGL site's chosen 3D model, by its render (the model is prepared while the Plan runs). */
  @Get(':slug/site/models/:key/poster')
  async modelPoster(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Param('key') key: string, @Res() res: Response) {
    const abs = this.sites.modelPoster(await this.site(user, slug), key);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-cache');
    createReadStream(abs).pipe(res);
  }

  /** A 3D parallax site's prepared photo: `photo` (as it is) or `subject` (cut out): what the Plan page shows for `scene:<key>`. */
  @Get(':slug/site/pictures/:key/:which')
  async picture(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Param('key') key: string, @Param('which') which: string, @Res() res: Response) {
    const abs = this.sites.picture(await this.site(user, slug), key, which);
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-cache');
    createReadStream(abs).pipe(res);
  }

  /** What visitors sent through the site's forms, newest first (the preview's Inbox). */
  @Get(':slug/site/outbox')
  async outbox(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.sites.outbox(await this.site(user, slug));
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

  /** What the AI spent on the project, from the interview on: tokens and API-equivalent cost per call. */
  @Get(':slug/usage')
  async usageOf(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    const p = await this.projects.find(user, slug);
    return this.usage.forProject(p.id);
  }

  /** The data model, workflows and demo-data summary on disk (the Spec page when nothing is streaming). */
  @Get(':slug/spec/model')
  specModel(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.spec.model(user, slug);
  }

  /** "Try another look": a Spec job that designs a new look for the app, the data model untouched. */
  @Post(':slug/spec/look')
  tryLook(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.jobs.tryLook(user, slug);
  }

  /** A change to the spec, in the person's words: runs a Spec job that edits and re-checks it. */
  @Post(':slug/spec/edit')
  editSpec(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body() body: Record<string, unknown>) {
    return this.jobs.editSpec(user, slug, typeof body?.prompt === 'string' ? body.prompt : '');
  }

  /** A change to the running app, in the person's words (the Preview's chat); `page`: the path they are looking at. */
  @Post(':slug/changes')
  requestChange(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body() body: Record<string, unknown>) {
    return this.jobs.requestChange(user, slug, typeof body?.prompt === 'string' ? body.prompt : '', typeof body?.page === 'string' ? body.page : undefined);
  }

  /** Undoes a change: the app goes back to how it was before it. */
  @Post(':slug/changes/:job/undo')
  undoChange(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Param('job') job: string) {
    return this.jobs.undoChange(user, slug, job);
  }

  /** Approves the latest (passed) spec and queues the Build from it. */
  @Post(':slug/spec/approve')
  approveSpec(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.jobs.approveSpec(user, slug);
  }

  /** The app's screenshot for the project list (Studio's own, else the build crawl's). */
  @Get(':slug/thumb')
  async thumb(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Res() res: Response) {
    const p = await this.projects.find(user, slug);
    const t = this.preview.thumb(p.slug);
    if (!t) throw new NotFoundException('No screenshot yet');
    // The URL carries the file's version, so a browser may keep it.
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    createReadStream(t.file).pipe(res);
  }

  /** A picture from a build's tour of the running app (one page). */
  @Get(':slug/shots/:page')
  async shot(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Param('page') page: string, @Res() res: Response) {
    const p = await this.projects.find(user, slug);
    if (!/^[A-Za-z0-9_-]+$/.test(page)) throw new NotFoundException('No such picture');
    const file = this.preview.shotFile(p.slug, page);
    if (!existsSync(file)) throw new NotFoundException('No such picture');
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    createReadStream(file).pipe(res);
  }

  /** Restarts the last passed build's app if it was stopped. */
  @Post(':slug/preview/wake')
  @HttpCode(200)
  async wake(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    const p = await this.projects.find(user, slug);
    if (!(await this.projects.view(p)).preview) throw new HttpException('Nothing has been built yet', HttpStatus.BAD_REQUEST);
    const r = await this.preview.wake(p.id, p.slug, p.kind);
    if (!r.ok) throw new HttpException(`The preview didn’t start. ${r.logTail.split('\n').filter(Boolean).slice(-2).join(' ')}`.trim(), HttpStatus.BAD_GATEWAY);
    return this.projects.get(user, slug);
  }
}
