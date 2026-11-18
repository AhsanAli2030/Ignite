import { BadRequestException, Body, Controller, HttpCode, Logger, Post, Res, ServiceUnavailableException } from '@nestjs/common';
import type { Response } from 'express';
import { FIRST_READ, firstReadRequestSchema, firstReadSchema, type FirstRead, type FirstReadAnswer } from './shared';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';
import { FIRST_READ_ENTRY, REPO, claudeChildEnv, claudeProblem, withKey } from './paths';
import { killGroup, spawnGroup, type Running } from './proc';

/**
 * The script a read is asked of, and how long it may take before it is given up, in ms (a little under the page's own wait, so the page hears "couldn't" from
 * here and not from its clock), and what starts and ends its process. In an object so that a test can put its own there (as `dotenv.file` is).
 */
export const firstReadEntry = { file: FIRST_READ_ENTRY, giveUpMs: FIRST_READ.waitMs - 500, spawn: spawnGroup, kill: killGroup };


/**
 * /apis/v1/studio/first-read — Home's first read of the words in the composer (docs/superpowers/specs/2026-11-17-studio-home-alive-design.md §2): what the
 * sentence names, for the page to draw while it is still being written. One small model call (builder/src/first-read.ts), spawned the way the namer is. It
 * is paid as the interview is (`STUDIO_CLAUDE_AUTH`, paths.ts): with a key (`api-key`, `interview-key`) the script asks the Claude API itself, about a second;
 * on the subscription it goes through Claude Code, about two. Nothing is kept: no project exists yet.
 *
 * One read at a time for a person: a newer one ends the one before (the page has dropped its answer already), and a request that is closed ends its read.
 * `ponytail`: what a read spends is not recorded (usage is kept by project, and there is none yet); add a usage entry without a project when that matters.
 */
@Controller('studio/first-read')
export class FirstReadController {
  private readonly log = new Logger('FirstRead');
  private readonly running = new Map<string, Running>();

  @Post()
  @HttpCode(200)
  async read(@CurrentUser() user: AuthUser, @Body() body: unknown, @Res({ passthrough: true }) res: Response): Promise<FirstReadAnswer> {
    const req = firstReadRequestSchema.safeParse(body);
    if (!req.success || req.data.line.trim().length < FIRST_READ.minChars) throw new BadRequestException('Nothing to read yet');
    if (claudeProblem(true)) throw new ServiceUnavailableException('Studio can’t reach Claude');
    const { line, kind, had } = req.data;
    void firstReadEntry.kill(this.running.get(user.id)?.child.pid, 300);
    let read: FirstRead | null = null;
    let why = 'it ended with no read';
    const run = firstReadEntry.spawn('bun', [firstReadEntry.file, '--line', line, ...(kind ? ['--kind', kind.toLowerCase()] : []), ...(had?.length ? ['--had', JSON.stringify(had)] : [])], {
      cwd: REPO,
      env: claudeChildEnv(true),
      onLine: (l) => {
        try {
          const e = JSON.parse(l) as { type?: string; read?: unknown; message?: unknown };
          if (e.type === 'error' && typeof e.message === 'string') why = e.message;   // what the script says went wrong (a key that was refused), for the log
          const got = e.type === 'read' ? firstReadSchema.safeParse(e.read) : null;
          // (checked again here: what leaves this server is a read the page can draw, with every span inside the words that were sent)
          if (got?.success && [...got.data.pages, ...got.data.people, ...got.data.records].every((x) => x.span[1] <= line.length)) read = got.data;
        } catch { /* not an event */ }
      },
    });
    this.running.set(user.id, run);
    const t0 = Date.now();
    const end = (reason: string) => { why = reason; void firstReadEntry.kill(run.child.pid, 300); };
    const timer = setTimeout(() => end('it took too long'), firstReadEntry.giveUpMs);
    res.on('close', () => { if (!res.writableEnded) end('the page went on'); });   // to newer words, or away
    try {
      await run.done;
    } catch { /* it ended without a read: said below */ } finally {
      clearTimeout(timer);
      if (this.running.get(user.id) === run) this.running.delete(user.id);
    }
    if (!read) {
      if (why !== 'the page went on') this.log.warn(`No read after ${Date.now() - t0} ms: ${this.running.get(user.id) && this.running.get(user.id) !== run ? 'a newer read took its place' : why}`);   // (a page that went on is not a failure)
      throw new ServiceUnavailableException('Studio couldn’t read that just now');
    }
    return { ...(read as FirstRead), pauseMs: FIRST_READ.pauseMs[withKey(true) ? 'key' : 'subscription'] };   // with a key a read is quick, so the page may ask sooner
  }
}
