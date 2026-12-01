import { Controller, Get, HttpCode, NotFoundException, Param, Post, Query, Req, Res } from '@nestjs/common';
import { STUDIO_ROLE } from './worker.service';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { jobDir } from '../paths';
import type { LiveEvent, StoredJobEvent } from '../shared';
import { openSse } from '../sse';
import { JobsService, doneFromRow } from './jobs.service';
import { WorkerService } from './worker.service';

/** How long a job's stream stays open after a `late` done, waiting for its `late.done`. */
const LATE_MS = 5 * 60_000;

/** /apis/v1/studio/jobs — one build, its live event stream, cancel and retry. */
@Controller('studio/jobs')
export class JobsController {
  constructor(private readonly jobs: JobsService, private readonly worker: WorkerService) {}

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobs.get(user, id);
  }

  /**
   * Replays stored events after Last-Event-ID (or ?after=), then streams new ones until the build's
   * `done` event — or, after a `late` done (the last pictures, the compile check and the app's first answer follow it), until
   * `late.done`, while the worker still does that work (at most LATE_MS). Subscribes before replaying so nothing falls between the two.
   */
  @Get(':id/events')
  async events(@CurrentUser() user: AuthUser, @Param('id') id: string, @Query('after') after: string | undefined, @Req() req: Request, @Res() res: Response) {
    const job = await this.jobs.find(user, id);
    let sent = Number(req.headers['last-event-id'] ?? after ?? 0) || 0;
    const sse = openSse(res);
    const pending: StoredJobEvent[] = [];
    let replaying = true;
    let ended = false;
    let lateTimer: NodeJS.Timeout | undefined;
    const end = () => { ended = true; clearTimeout(lateTimer); this.jobs.bus.off(id, onEvent); sse.end(); };
    const deliver = (e: StoredJobEvent) => {
      if (e.seq <= sent || ended) return;
      sse.send(e, e.seq);
      sent = e.seq;
      if (e.type === 'late.done') end();
      else if (e.type === 'done') {
        // what follows a late done comes only while the worker is at it (an API restarted since has nothing more to send)
        if (!e.late || !this.worker.lateRunning(id)) end();
        else lateTimer ??= setTimeout(end, LATE_MS);
      }
    };
    const onEvent = (e: StoredJobEvent) => (replaying ? pending.push(e) : deliver(e));
    // what is being written right now: sent as it comes, with no id (it never moves the replay cursor),
    // and dropped while the stored events replay
    const onLive = (e: LiveEvent) => { if (!replaying) sse.send(e); };
    this.jobs.bus.on(id, onEvent);
    this.jobs.bus.on(`${id}:live`, onLive);
    sse.onClose(() => { clearTimeout(lateTimer); this.jobs.bus.off(id, onEvent); this.jobs.bus.off(`${id}:live`, onLive); });
    for (const e of await this.jobs.eventsAfter(id, sent)) deliver(e);
    replaying = false;
    for (const e of pending.sort((a, b) => a.seq - b.seq)) deliver(e);
    // a build run by another process (a worker, STUDIO_ROLE) reaches this one through the database: what it stored is read
    // every second (seq keeps each event once, whichever way it came)
    if (STUDIO_ROLE === 'web') {
      const tail = setInterval(async () => {
        if (ended || !sse.open) return clearInterval(tail);
        for (const e of await this.jobs.eventsAfter(id, sent).catch(() => [])) deliver(e);
      }, 1000);
      sse.onClose(() => clearInterval(tail));
    }
    // A finished build with no stored `done` (older data) ends the stream with one made from its row: the page closes on a `done`, where a stream that just ends is opened again, for ever.
    const fresh = await this.jobs.find(user, id);
    if (sse.open && !ended && !lateTimer && !this.worker.lateRunning(id) && !['QUEUED', 'RUNNING'].includes(fresh.status) && !(await this.jobs.eventsAfter(id, sent)).length) {
      this.jobs.bus.off(id, onEvent);
      sse.send({ ...doneFromRow(fresh), seq: sent + 1, at: new Date().toISOString() }, sent + 1);
      sse.end();
    }
    void job;
  }

  /** The check of every page as every role after a build was ready (WorkerService.qa): running, done with what it found, or none. */
  @Get(':id/qa')
  async qa(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.jobs.find(user, id);
    const file = path.join(jobDir(id), 'qa.json');
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { status: 'none' };
  }

  /** A picture of a page — a change's before and after, or a page of the app as the build made it (pages-run writes them into the job's shots/ folder). */
  @Get(':id/shots/:file')
  async shot(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('file') file: string, @Res() res: Response) {
    await this.jobs.find(user, id);
    if (!/^(before|after|page)-[A-Za-z0-9_-]+\.(png|jpg)$/.test(file)) throw new NotFoundException('No such picture');
    const abs = path.join(jobDir(id), 'shots', file);
    if (!existsSync(abs)) throw new NotFoundException('No such picture');
    // written once by the change that took it (a new change is a new job)
    res.setHeader('Content-Type', file.endsWith('.jpg') ? 'image/jpeg' : 'image/png');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    createReadStream(abs).pipe(res);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  async cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.jobs.find(user, id);
    await this.worker.cancel(id);
    return this.jobs.get(user, id);
  }

  @Post(':id/retry')
  retry(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobs.retry(user, id);
  }

  /** A stopped build continued from where it stopped: what it wrote and checked is kept. */
  @Post(':id/continue')
  continueBuild(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobs.continue(user, id);
  }
}
