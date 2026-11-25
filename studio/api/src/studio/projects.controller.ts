import { Body, ConflictException, Controller, Delete, Get, HttpCode, HttpException, HttpStatus, Logger, NotFoundException, Param, Patch, Post, Query, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { createReadStream, existsSync } from 'node:fs';
import type { Project as ProjectRow } from '../prisma/client';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';
import { AssetsService, type AssetOwner } from './assets.service';
import { interviewErrorEvent } from './interview-error';
import { InterviewRuns, type Busy, type RunKind } from './interview-runs';
import { InterviewService } from './interview.service';
import { claudeProblem } from './paths';
import { JobsService } from './jobs/jobs.service';
import { PreviewService } from './preview.service';
import { ProjectsService, assertWritable } from './projects.service';
import { BRIEF_ASKING, BRIEF_READING, answersBodySchema, briefReady, readPick, type InterviewEvent, type InterviewState, type Target } from './shared';
import { SITE_FIRST_QUESTION, SiteInterviewService } from './site/site-interview.service';
import { SiteService } from './site/site.service';
import { checkSiteUrl } from './site/source-url';
import { SpecService } from './spec.service';
import { openSse, type Sse } from './sse';
import { readNotes, readTarget } from './target';
import { UsageService } from './usage.service';

/** What an app's interview routes say when they refuse (409). */
const ANSWERED = 'These questions were already answered. Reload the page.';
const NOTHING_TO_RETRY = 'Nothing is waiting to be tried again.';
const BRIEF_APPROVED = 'The brief is approved: ask for changes to the plan or the app.';
const MOVED_ON = 'The interview moved on while that was sent. Reload the page.';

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

  /** The 409 while the project is busy: a run of Studio's under way, or its brief being approved. */
  private busy(busy: Busy) {
    return new ConflictException(busy === 'approving' ? 'The brief is being approved.' : 'Studio is still reading your last answer.');
  }

  /** Starts the project's interview run, or refuses (409) while one is under way. The check and the start are one step, so two answers cannot both get in. */
  private beginRun(p: ProjectRow, kind: RunKind) {
    const busy = this.runs.live(p.id);
    if (busy) throw this.busy(busy);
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

  /** An app's own routes (its interview's round, Try again) answer only for an app: a website's interview asks one question a turn. */
  private async app(user: AuthUser, slug: string) {
    const p = await this.projects.find(user, slug);
    if (p.kind === 'SITE') throw new NotFoundException('This project isn’t an app');
    return p;
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.projects.list(user);
  }

  /**
   * One line in, a project out. It returns at once with `thinking: true`; in the background an app's description is read and its
   * understanding written (then its first round of questions, or the whole brief and its end), a website's opening question is written, and the interview page
   * follows it.
   */
  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    if (body?.kind === 'SITE' && body?.source && typeof body.source === 'object') {
      // a website read from its address (an EXPLORE job): the job writes the brief, no interview is asked
      const source = body.source as { url?: unknown; request?: unknown; permission?: unknown };
      const url = await checkSiteUrl(source.url);
      if (source.permission !== true) throw new HttpException('Confirm that you own this site or have permission to use its content', HttpStatus.BAD_REQUEST);
      const request = typeof source.request === 'string' ? source.request.trim().slice(0, 4000) : '';
      const site = await this.projects.createFromUrl(user, url, request, body.depth);
      await this.jobs.startExplore(site, { url: url.toString(), request });
      return this.projects.get(user, site.slug);
    }
    const kind = body?.kind === 'SITE' ? 'SITE' : 'APP';
    const p = await this.projects.create(user, typeof body?.line === 'string' ? body.line : '', body?.depth, kind);
    // a brief supplied directly (the bench, studio/builder/src/bench.ts): no interview to run, so it is done from the start
    if (kind === 'APP' && body?.interview === false) {
      await this.projects.addMessage(p.id, { role: 'STUDIO', text: 'Brief supplied directly.', form: { kind: 'done', summary: '', decided: [], ready: true } });
      return this.projects.get(user, p.slug);
    }
    const run = this.runs.begin(p.id, 'opening');
    void (kind === 'APP' ? this.readRun(p, run) : this.openInterview(p, run));
    return this.projects.get(user, p.slug);
  }

  /**
   * An app's read in the background (`InterviewService.read`: the description, the answers, or Try again). Its events are kept in `run`
   * for the pages that follow it; what goes wrong is said as the run's `error` (the interview is then stalled, its reason on the project),
   * and the run ends with it. The look is asked for once (`lookOnce`).
   */
  private async readRun(p: ProjectRow, run: ReturnType<InterviewRuns['begin']>) {
    const look = this.lookOnce(p);
    try {
      await this.interview.read(p, run.emit, undefined, { onSaved: look.onSaved });
    } catch (e) {
      this.log.warn(`the interview of ${p.slug} stalled: ${(e as Error).message}`);
      run.emit(interviewErrorEvent(e));
    } finally {
      run.end();
      look.after();
    }
  }

  /**
   * The look of a read's brief, asked for once: the moment the read saves the brief (a round is shown, or it is done), so the look and
   * the demo rows are made while the person reads the brief; else when the read is over. Only a brief that can be approved gets one
   * (`briefOpen`): a round asked first leaves it unfinished, so its look waits for the read that writes the plan.
   */
  private lookOnce(p: ProjectRow) {
    let asked = false;
    return {
      onSaved: () => { asked = true; void this.lookAfter(p); },
      after: () => { if (!asked) void this.lookAfter(p); },
    };
  }

  /** A website's opening question, with Claude, or its fixed one when Claude can't answer in time. Its events are kept in `run` for a page that arrives while it is written. */
  private async openInterview(p: ProjectRow, run: ReturnType<InterviewRuns['begin']>) {
    try {
      if (this.interview.ready()) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 90_000);
        try {
          await this.siteInterview.turn(p, run.emit, ctrl.signal);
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

  /**
   * Words the person sends to the interview, streamed as server-sent InterviewEvents. The page closing does not cancel the run: what it is
   * for is still saved, and a page that comes back follows it. A website's are its answer to the open question, one turn (`pick`: the answer
   * is a suggestion of the question it replies to, several of a multi's, or a number, read by `readPick`; see `applyPick`). An app's are
   * taken by where its interview stands (`appMessage`). `target`: what an app's words point at (read by `readTarget`).
   */
  @Post(':slug/messages')
  async answer(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body() body: Record<string, unknown>, @Req() req: Request, @Res() res: Response) {
    const p = await this.projects.find(user, slug);
    assertWritable(p);
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!text) throw new HttpException('Write an answer first', HttpStatus.BAD_REQUEST);
    if (!this.interview.ready()) throw new HttpException(claudeProblem(true) ?? 'Claude isn’t available', HttpStatus.SERVICE_UNAVAILABLE);
    if (p.kind !== 'SITE') return this.appMessage(p, text.slice(0, 8000), readTarget(body?.target, this.warn), res);
    const run = this.beginRun(p, 'turn');
    try {
      await this.projects.answer(p.id, text.slice(0, 8000));
    } catch (e) {
      run.end();
      throw e;
    }
    await this.pipeRun(res, run, (emit) => this.siteInterview.turn(p, emit, undefined, readPick(body?.pick)));
    void this.lookAfter(p);
    void req;
  }

  /**
   * An app's words, taken by where its interview stands (`messageWay`). Once it is done (or is an older one whose brief can be approved)
   * they are a change request: kept as the person's message, read as an edit (`InterviewService.edit`), and answered by Studio's reply
   * before `edit.done`. While it is stalled (or is an older one to wrap up) they are more of what the person wants: kept, and read with the
   * rest (`InterviewService.read`). The way is checked again once the run has begun, so words never land in an interview that moved on.
   */
  private async appMessage(p: ProjectRow, text: string, target: Target | undefined, res: Response) {
    const way = await this.messageWay(p);
    const run = this.beginRun(p, way === 'change' ? 'edit' : 'opening');
    try {
      if ((await this.messageWay(p, false)) !== way) throw new ConflictException(MOVED_ON);
      await this.projects.addMessage(p.id, { role: 'PERSON', text });
    } catch (e) {
      run.end();
      throw e;
    }
    if (way === 'change') {
      await this.pipeRun(res, run, (emit) => this.interview.edit(p, text, emit, undefined, target, { reply: true }));
      void this.lookAfter(p);
      return;
    }
    const look = this.lookOnce(p);
    await this.pipeRun(res, run, (emit) => this.interview.read(p, emit, undefined, { onSaved: look.onSaved }));
    look.after();
  }

  /**
   * How an app takes the words sent to its interview: `change` once it is done (or is an older one whose brief can be approved), `read`
   * while it is stalled (or is an older one). Refused (409) while its round waits for its answers (BRIEF_ASKING: the card is where they
   * go), while Studio reads, and once the brief is approved. `thinking`: as `ProjectsService.interviewOf` takes it.
   */
  private async messageWay(p: ProjectRow, thinking?: boolean): Promise<'change' | 'read'> {
    const state = await this.projects.interviewState(p, thinking);
    if (state === 'asking') throw new ConflictException(BRIEF_ASKING);
    if (state === 'reading' || state === 'working') throw this.busy(this.runs.live(p.id) ?? 'opening');
    const cur = await this.projects.latestBrief(p.id);
    if (cur?.approvedAt) throw new ConflictException(BRIEF_APPROVED);
    return state === 'done' || (state === 'legacy' && !!cur && briefReady(this.projects.briefData(cur))) ? 'change' : 'read';
  }

  /**
   * The answers to an app's round, all at once (`AnswersBody`; a question left out is blank, which keeps Studio's pick): kept as the
   * person's message, with the round's batch, then read in the background (an `answers` run: round 1's writes the plan and finishes, or
   * asks one short follow-up round; the follow-up's always finishes). It answers at once with the project (`thinking`, interview
   * `working`); the page follows the read at :slug/interview/events. 400 for answers that don't fit; 409 while Studio is busy, and when
   * these questions are not the latest round, the one waiting for its answers (checked again once the run has begun, so two sends of
   * one round never both keep their answers, and round 1's id never answers the follow-up); 404 for a website.
   */
  @Post(':slug/answers')
  @HttpCode(200)
  async answers(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body() body: Record<string, unknown>) {
    const p = await this.app(user, slug);
    assertWritable(p);
    const parsed = answersBodySchema.safeParse(body ?? {});
    if (!parsed.success) throw new HttpException('Those answers don’t fit the questions', HttpStatus.BAD_REQUEST);
    if (!this.interview.ready()) throw new HttpException(claudeProblem(true) ?? 'Claude isn’t available', HttpStatus.SERVICE_UNAVAILABLE);
    const { questionsId } = parsed.data;
    const waiting = await this.projects.interviewOf(p);
    if (waiting.round?.id !== questionsId) throw waiting.state === 'reading' || waiting.state === 'working' ? this.busy(this.runs.live(p.id) ?? 'answers') : new ConflictException(ANSWERED);
    const run = this.beginRun(p, 'answers');
    try {
      const again = await this.projects.interviewOf(p, false);
      if (!again.round || again.round.id !== questionsId) throw new ConflictException(ANSWERED);
      await this.projects.addAnswers(p.id, parsed.data, again.round.questions, again.round.batch);
    } catch (e) {
      run.end();
      throw e;
    }
    void this.readRun(p, run);
    return this.projects.get(user, slug);
  }

  /**
   * Try again: an app's read, run again in the background, as the first one is. For a read that stopped (the interview is stalled, with
   * its reason on the project), and for an older interview that asked one question a turn and never finished, wrapped up in one read.
   * 409 for anything else (checked again once the run has begun) and while Studio is busy; 404 for a website.
   */
  @Post(':slug/interview/retry')
  @HttpCode(200)
  async retryInterview(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    const p = await this.app(user, slug);
    assertWritable(p);
    if (!this.interview.ready()) throw new HttpException(claudeProblem(true) ?? 'Claude isn’t available', HttpStatus.SERVICE_UNAVAILABLE);
    const waits = (s: InterviewState) => s === 'stalled' || s === 'legacy';
    const state = await this.projects.interviewState(p);
    if (!waits(state)) throw state === 'reading' || state === 'working' ? this.busy(this.runs.live(p.id) ?? 'opening') : new ConflictException(NOTHING_TO_RETRY);
    const run = this.beginRun(p, 'opening');
    try {
      if (!waits(await this.projects.interviewState(p, false))) throw new ConflictException(NOTHING_TO_RETRY);
    } catch (e) {
      run.end();
      throw e;
    }
    void this.readRun(p, run);
    return this.projects.get(user, slug);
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
    void this.lookAfter(p);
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
    const view = p.kind === 'SITE' ? await this.sites.patchBrief(p, body ?? {}) : await this.projects.patchBrief(user, slug, body ?? {});
    // an edit that changes what the look is made from gets it made again (an unchanged one is kept)
    void this.lookAfter(p);
    return view;
  }

  /**
   * The look (an app's, with its demo data; a website's design) made in the background for the brief as it is now, once the brief is open for
   * review, so Approve finds it ready (a LOOK job; `jobs.prepareLook` makes nothing while the one made still fits). Approve makes it in any case.
   */
  private async lookAfter(p: ProjectRow) {
    try {
      if (await this.projects.briefOpen(p)) await this.jobs.prepareLook(p);
    } catch (e) {
      this.log.warn(`look for ${p.slug}: ${(e as Error).message}`);
    }
  }

  /** "Try another look" before the brief is approved (an app's, or a website's design): a new look made in the background (a LOOK job), clear of the one shown. */
  @Post(':slug/brief/look')
  @HttpCode(200)
  async anotherLook(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.jobs.anotherLook(user, slug);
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
    const p = await this.site(user, slug);
    assertWritable(p);
    return this.jobs.exploreAgain(user, p, body ?? {});
  }

  /** Drops the URL and opens the interview: for a site Studio couldn't read. */
  @Post(':slug/interview')
  @HttpCode(200)
  async useInterview(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    const p = await this.site(user, slug);
    assertWritable(p);
    await this.jobs.assertNotRunning(p.id);
    const run = this.beginRun(p, 'opening');
    try {
      await this.sites.dropSource(p);
    } catch (e) {
      run.end();
      throw e;
    }
    void this.openInterview(p, run);
    return this.projects.get(user, slug);
  }

  /* ---------- a project's images (an app's and a website's alike) ---------- */

  @Get(':slug/assets')
  async assets(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.store.views(await this.owner(user, slug));
  }

  /** Uploads an image. The hard limit here only cuts off a runaway body: the store refuses over 8 MB in words. An upload can change the look (a logo gives it its colours). */
  @Post(':slug/assets')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 16 * 1024 * 1024, files: 1 } }))
  async addAsset(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @UploadedFile() file: { originalname: string; size: number; buffer: Buffer } | undefined, @Body() body: Record<string, unknown>) {
    const p = await this.projects.find(user, slug);
    assertWritable(p);
    const saved = p.kind === 'SITE' ? this.sites.addAsset(p.slug, file, body ?? {}) : this.store.add({ slug: p.slug, kind: p.kind }, file, body ?? {});
    void this.lookAfter(p);
    return saved;
  }

  @Patch(':slug/assets/:key')
  async patchAsset(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Param('key') key: string, @Body() body: Record<string, unknown>) {
    const p = await this.projects.find(user, slug);
    assertWritable(p);
    const saved = this.store.patch({ slug: p.slug, kind: p.kind }, key, body ?? {});
    void this.lookAfter(p);
    return saved;
  }

  /** 409 when a page, the plan or the look still shows the image, or a change that is waiting or running was given it. */
  @Delete(':slug/assets/:key')
  async removeAsset(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Param('key') key: string) {
    const p = await this.projects.find(user, slug);
    assertWritable(p);
    const done = this.store.remove({ slug: p.slug, kind: p.kind }, key, await this.jobs.attachedToRunning(p.id));
    void this.lookAfter(p);
    return done;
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

  /** A cinematic site's chosen clip, by its first frame (the clip is prepared while the Plan runs). */
  @Get(':slug/site/videos/:key/poster')
  async videoPoster(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Param('key') key: string, @Res() res: Response) {
    const abs = this.sites.videoPoster(await this.site(user, slug), key);
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-cache');
    createReadStream(abs).pipe(res);
  }

  /** The person's own 3D models (.glb): their products, which the Plan uses first. Uploading one asks for live 3D. */
  @Get(':slug/site/own-models')
  async ownModels(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.sites.ownModels(await this.site(user, slug)).map(({ key, label, bytes }) => ({ key, label, bytes }));
  }

  @Post(':slug/site/own-models')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 48 * 1024 * 1024, files: 1 } }))
  async addOwnModel(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @UploadedFile() file: { originalname: string; size: number; buffer: Buffer } | undefined, @Body() body: Record<string, unknown>) {
    const p = await this.site(user, slug);
    assertWritable(p);
    const added = this.sites.addOwnModel(p, file, body ?? {});
    return { ...added, kitAdded: await this.sites.uploadAsks(p, 'webgl', added.label) };
  }

  @Delete(':slug/site/own-models/:key')
  async removeOwnModel(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Param('key') key: string) {
    const p = await this.site(user, slug);
    assertWritable(p);
    return this.sites.removeOwnModel(p, key);
  }

  /** The person's own clips (.mp4 / .mov): their real footage, which the Plan offers first. Uploading one asks for film. */
  @Get(':slug/site/own-videos')
  async ownVideos(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.sites.ownVideos(await this.site(user, slug)).map(({ key, label, bytes }) => ({ key, label, bytes }));
  }

  @Post(':slug/site/own-videos')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 210 * 1024 * 1024, files: 1 } }))
  async addOwnVideo(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @UploadedFile() file: { originalname: string; size: number; buffer: Buffer } | undefined, @Body() body: Record<string, unknown>) {
    const p = await this.site(user, slug);
    assertWritable(p);
    const added = this.sites.addOwnVideo(p, file, body ?? {});
    return { ...added, kitAdded: await this.sites.uploadAsks(p, 'cinematic', added.label) };
  }

  @Delete(':slug/site/own-videos/:key')
  async removeOwnVideo(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Param('key') key: string) {
    const p = await this.site(user, slug);
    assertWritable(p);
    return this.sites.removeOwnVideo(p, key);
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

  /**
   * Freezes the brief and queues its plan. Refused (409) while Studio is still reading an answer: that turn would write the answer into the
   * brief after it was approved, as a new version, and the project would fall back to drafting with a plan made without it. The project is
   * held while it is approved, so no answer can start being read in between. Refused too while an app's round waits for its answers
   * (BRIEF_ASKING): they would change the brief, so the person answers them, or lets Studio decide, first. That is asked before the hold:
   * the check of what is under way and the hold are one step (nothing awaited between them), or a run begun in the gap would fail the hold.
   * And it is asked once more under the hold, where nothing can change it: a read that kept its round while the first check was being
   * answered was still under way then (so it read as reading, not asking), and has settled by the time of the hold.
   */
  @Post(':slug/brief/approve')
  async approve(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    const p = await this.projects.find(user, slug);
    assertWritable(p);
    if (p.kind !== 'SITE' && (await this.projects.interviewState(p)) === 'asking') throw new ConflictException(BRIEF_ASKING);
    const busy = this.runs.live(p.id);
    if (busy) throw new ConflictException(busy === 'approving' ? 'The brief is being approved.' : BRIEF_READING);
    const release = this.runs.hold(p.id);
    try {
      if (p.kind !== 'SITE' && (await this.projects.interviewState(p, false)) === 'asking') throw new ConflictException(BRIEF_ASKING);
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
