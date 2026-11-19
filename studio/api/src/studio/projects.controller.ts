import { Body, ConflictException, Controller, Delete, Get, HttpCode, HttpException, HttpStatus, Logger, NotFoundException, Param, Patch, Post, Query, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { createReadStream, existsSync } from 'node:fs';
import type { Project as ProjectRow } from '../prisma/client';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';
import { AssetsService, type AssetOwner } from './assets.service';
import { interviewErrorEvent } from './interview-error';
import { InterviewRuns, type RunKind } from './interview-runs';
import { InterviewService } from './interview.service';
import { claudeProblem } from './paths';
import { JobsService } from './jobs/jobs.service';
import { PreviewService } from './preview.service';
import { FIRST_QUESTION, ProjectsService, assertWritable } from './projects.service';
import { BRIEF_READING, readPick, type InterviewEvent } from './shared';
import { SITE_FIRST_QUESTION, SiteInterviewService } from './site/site-interview.service';
import { SiteService } from './site/site.service';
import { SpecService } from './spec.service';
import { openSse, type Sse } from './sse';
import { readNotes, readTarget } from './target';
import { UsageService } from './usage.service';

/** /apis/v1/studio/projects — projects, the interview, briefs, builds, spec and preview of each. */
@Controller('studio/projects')
export class ProjectsController {
  private readonly log = new Logger('Projects');
  /** What `readTarget` and `readNotes` say when they drop what does not pass: pointing never fails a request. */
  private readonly warn = (m: string) => this.log.warn(m);

  constructor(
    private readonly projects: ProjectsService,
    private readonly interview: InterviewService,
    private readonly jobs: JobsService,
    private readonly spec: SpecService,
    private readonly preview: PreviewService,
    private readonly usage: UsageService,
    private readonly sites: SiteService,
    private readonly siteInterview: SiteInterviewService,
    private readonly store: AssetsService,
    private readonly runs: InterviewRuns,
  ) {}

  /** A project's images: an app's and a website's alike. */
  private async owner(user: AuthUser, slug: string): Promise<AssetOwner> {
    const p = await this.projects.find(user, slug);
    return { slug: p.slug, kind: p.kind };
  }

  /** The project's images, for a route that writes them: an archived project takes none. */
  private async writableOwner(user: AuthUser, slug: string): Promise<AssetOwner> {
    const p = await this.projects.find(user, slug);
    assertWritable(p);
    return { slug: p.slug, kind: p.kind };
  }

  /** Starts the project's interview run, or refuses (409) while one is under way. The check and the start are one step, so two answers cannot both get in. */
  private beginRun(p: ProjectRow, kind: RunKind) {
    const busy = this.runs.live(p.id);
    if (busy) throw new ConflictException(busy === 'approving' ? 'The brief is being approved.' : 'Studio is still reading your last answer.');
    return this.runs.begin(p.id, kind);
  }

  /**
   * Streams a run to the request that started it: every event goes to the run's followers and to this stream, what goes wrong is sent
   * as an `error` event, and the run ends with the stream. The page closing does not cancel the run (a page that reloads follows it
   * through the run's own stream); a write to a closed stream is dropped, and the service's time limit still ends a run that hangs.
   */
  private async pipeRun(res: Response, run: ReturnType<InterviewRuns['begin']>, go: (emit: (e: InterviewEvent) => void) => Promise<unknown>) {
    let sse: Sse | undefined;
    const emit = (e: InterviewEvent) => {
      run.emit(e);
      sse?.send(e);
    };
    try {
      sse = openSse(res);   // inside the try: whatever goes wrong from here on, `finally` ends the run, or the project would answer 409 and say `thinking` until a restart
      await go(emit);
    } catch (e) {
      if (!sse) throw e;   // the stream never opened: there is nothing to say it to, and the request is answered with the failure
      emit(interviewErrorEvent(e));
    } finally {
      sse?.end();
      run.end();
    }
  }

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
    const p = await this.projects.create(user, typeof body?.line === 'string' ? body.line : '', body?.depth, body?.kind === 'SITE' ? 'SITE' : 'APP');
    void this.openInterview(p, this.runs.begin(p.id, 'opening'));
    return this.projects.get(user, p.slug);
  }

  /** Asks the opening question with Claude, or the fixed one when Claude can't answer in time. Its events are kept in `run` for a page that arrives while it is written. */
  private async openInterview(p: ProjectRow, run: ReturnType<InterviewRuns['begin']>) {
    try {
      if (this.interview.ready()) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 90_000);
        try {
          await (p.kind === 'SITE' ? this.siteInterview : this.interview).turn(p, run.emit, ctrl.signal);
          return;
        } catch {
          /* fall back to the fixed first question */
        } finally {
          clearTimeout(timer);
        }
      }
      await this.projects.addMessage(p.id, { role: 'STUDIO', ...(p.kind === 'SITE' ? SITE_FIRST_QUESTION : FIRST_QUESTION) });
    } catch (e) {
      this.log.warn(`could not open the interview for ${p.slug}: ${(e as Error).message}`);
    } finally {
      run.end();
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

  /** One interview turn, streamed as server-sent InterviewEvents. The page closing does not cancel it: the question is still asked and saved, and a page that comes back follows it. `pick`: the answer is a suggestion of the question it replies to, several of a multi's, or a number (read by `readPick`; see `applyPick`). */
  @Post(':slug/messages')
  async answer(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body() body: Record<string, unknown>, @Req() req: Request, @Res() res: Response) {
    const p = await this.projects.find(user, slug);
    assertWritable(p);
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!text) throw new HttpException('Write an answer first', HttpStatus.BAD_REQUEST);
    if (!this.interview.ready()) throw new HttpException(claudeProblem(true) ?? 'Claude isn’t available', HttpStatus.SERVICE_UNAVAILABLE);
    const run = this.beginRun(p, 'turn');
    try {
      await this.projects.answer(p.id, text.slice(0, 8000));
    } catch (e) {
      run.end();
      throw e;
    }
    await this.pipeRun(res, run, (emit) => (p.kind === 'SITE' ? this.siteInterview : this.interview).turn(p, emit, undefined, readPick(body?.pick)));
    void req;
  }

  /**
   * Words the person wrote into the brief (a sentence of their own, "Take out: …"), read and recorded without being an answer: no
   * message is made, so the open question stays open. Streams `brief.patch` and `coverage`, then `edit.done` (or `error`). The page
   * closing does not cancel it: what the run records is saved when it ends.
   */
  @Post(':slug/brief/edits')
  async edit(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body() body: Record<string, unknown>, @Res() res: Response) {
    const p = await this.projects.find(user, slug);
    assertWritable(p);
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!text) throw new HttpException('Write the change first', HttpStatus.BAD_REQUEST);
    if (!this.interview.ready()) throw new HttpException(claudeProblem(true) ?? 'Claude isn’t available', HttpStatus.SERVICE_UNAVAILABLE);
    await this.pipeRun(res, this.beginRun(p, 'edit'), (emit) => (p.kind === 'SITE' ? this.siteInterview : this.interview).edit(p, text.slice(0, 8000), emit, undefined, readTarget(body?.target, this.warn)));
  }

  /** The run under way for the project, as its own stream would have said it: every event so far, then the live ones, then the stream ends. With no run, it ends at once. */
  @Get(':slug/interview/events')
  async interviewEvents(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Res() res: Response) {
    const p = await this.projects.find(user, slug);
    const sse = openSse(res);
    sse.onClose(this.runs.follow(p.id, (e) => sse.send(e), () => sse.end()));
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
    assertWritable(p);
    if (p.kind === 'SITE') return this.sites.patchBrief(p, body ?? {});
    return this.projects.patchBrief(user, slug, body ?? {});
  }

  /* ---------- websites ---------- */

  /** The website's plan and look (null before the Plan stage), its pages for the preview and its uploads. */
  @Get(':slug/site')
  async siteView(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.sites.view(await this.site(user, slug));
  }

  /* ---------- a project's images (an app's and a website's alike) ---------- */

  @Get(':slug/assets')
  async assets(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.store.views(await this.owner(user, slug));
  }

  /** Uploads an image. The hard limit here only cuts off a runaway body: the store refuses over 8 MB in words. */
  @Post(':slug/assets')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 16 * 1024 * 1024, files: 1 } }))
  async addAsset(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @UploadedFile() file: { originalname: string; size: number; buffer: Buffer } | undefined, @Body() body: Record<string, unknown>) {
    return this.store.add(await this.writableOwner(user, slug), file, body ?? {});
  }

  @Patch(':slug/assets/:key')
  async patchAsset(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Param('key') key: string, @Body() body: Record<string, unknown>) {
    return this.store.patch(await this.writableOwner(user, slug), key, body ?? {});
  }

  /** 409 when a page, the plan or the look still shows the image, or a change that is waiting or running was given it. */
  @Delete(':slug/assets/:key')
  async removeAsset(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Param('key') key: string) {
    const p = await this.projects.find(user, slug);
    assertWritable(p);
    return this.store.remove({ slug: p.slug, kind: p.kind }, key, await this.jobs.attachedToRunning(p.id));
  }

  /** An upload's file, for Studio's own pages. An SVG can't run anything here: it is sandboxed if opened directly. */
  @Get(':slug/assets/:key')
  async assetFile(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Param('key') key: string, @Res() res: Response) {
    const f = this.store.file(await this.owner(user, slug), key);
    res.setHeader('Content-Type', f.type);
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-cache');
    createReadStream(f.abs).pipe(res);
  }

  /** What visitors sent through the site's forms, newest first (the preview's Inbox). */
  @Get(':slug/site/outbox')
  async outbox(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.sites.outbox(await this.site(user, slug));
  }

  /**
   * Freezes the brief and queues its plan. Refused (409) while Studio is still reading an answer: that turn would write the answer into the
   * brief after it was approved, as a new version, and the project would fall back to drafting with a plan made without it. The project is
   * held while it is approved, so no answer can start being read in between.
   */
  @Post(':slug/brief/approve')
  async approve(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    const p = await this.projects.find(user, slug);
    const busy = this.runs.live(p.id);
    if (busy) throw new ConflictException(busy === 'approving' ? 'The brief is being approved.' : BRIEF_READING);
    const release = this.runs.hold(p.id);
    try {
      return await this.jobs.approve(user, slug);
    } finally {
      release();
    }
  }

  @Get(':slug/jobs')
  jobsOf(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.jobs.list(user, slug);
  }

  /** The spec's tree and its versions (one per passed SPEC, BUILD or CHANGE job); `?version=N` reads that version, else the latest. */
  @Get(':slug/spec')
  specTree(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Query('version') version?: string) {
    return this.spec.tree(user, slug, version);
  }

  @Get(':slug/spec/file')
  specFile(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Query('path') file?: string, @Query('version') version?: string) {
    return this.spec.file(user, slug, file, version);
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

  /** A change to the spec, in the person's words: runs a Spec job that edits and re-checks it. `target`: what they pointed at. */
  @Post(':slug/spec/edit')
  editSpec(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body() body: Record<string, unknown>) {
    return this.jobs.editSpec(user, slug, typeof body?.prompt === 'string' ? body.prompt : '', readTarget(body?.target, this.warn));
  }

  /** A change to the running app, in the person's words (the Preview's chat); `page`: the path they are looking at; `assets`: keys of the project's images that go with it; `target`: what they pointed at; `notes`: what they wrote at parts of the app (with one, `prompt` may be empty). */
  @Post(':slug/changes')
  requestChange(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body() body: Record<string, unknown>) {
    return this.jobs.requestChange(user, slug, typeof body?.prompt === 'string' ? body.prompt : '', typeof body?.page === 'string' ? body.page : undefined, body?.assets, readTarget(body?.target, this.warn), readNotes(body?.notes, this.warn));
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
