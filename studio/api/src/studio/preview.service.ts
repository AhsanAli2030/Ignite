import { Injectable, Logger, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PrismaService } from '../prisma/prisma.service';
import { GEN, REPO, previewDir } from './paths';
import { alive, killGroup, spawnGroup, waitHttp } from './proc';

type Preview = { slug: string; pid: number; webPort: number; apiPort: number; startedAt: number; lastSeen: number };

const IDLE_MS = 30 * 60_000;

/**
 * Runs generated apps for the Preview tab: `bun --cwd gen-projects/<slug> dev` on the ports the
 * build reserved. Previews stop after 30 idle minutes (lastSeen moves whenever Studio reads the
 * project) and are stopped with the API. A pid file per preview lets a restarted API re-adopt one
 * that is still running.
 */
@Injectable()
export class PreviewService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('Preview');
  private readonly running = new Map<string, Preview>();
  private timer?: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    for (const f of readdirSync(previewDir()).filter((n) => n.endsWith('.json'))) {
      try {
        const p = JSON.parse(readFileSync(path.join(previewDir(), f), 'utf8')) as Preview;
        if (alive(p.pid)) this.running.set(p.slug, { ...p, lastSeen: Date.now() });
        else rmSync(path.join(previewDir(), f), { force: true });
      } catch { /* a broken pid file */ }
    }
    this.timer = setInterval(() => this.sweep(), 60_000);
  }

  async onApplicationShutdown() {
    clearInterval(this.timer);
    await Promise.all([...this.running.keys()].map((s) => this.stop(s)));
  }

  isRunning(slug: string) {
    const p = this.running.get(slug);
    if (p && !alive(p.pid)) { this.forget(slug); return false; }
    return !!p;
  }

  touch(slug: string) {
    const p = this.running.get(slug);
    if (p) p.lastSeen = Date.now();
  }

  list() {
    return [...this.running.values()].filter((p) => alive(p.pid));
  }

  private forget(slug: string) {
    this.running.delete(slug);
    rmSync(path.join(previewDir(), `${slug}.json`), { force: true });
  }

  private async sweep() {
    for (const p of this.running.values()) {
      if (!alive(p.pid)) this.forget(p.slug);
      else if (Date.now() - p.lastSeen > IDLE_MS) {
        this.log.log(`stopping idle preview ${p.slug}`);
        await this.stop(p.slug);
      }
    }
  }

  /** Starts (or restarts) the app and waits until its web and API answer. */
  async start(slug: string, webPort: number, apiPort: number, opts: { timeoutMs?: number; stop?: () => boolean } = {}): Promise<{ ok: boolean; logTail: string }> {
    await this.stop(slug);
    const logFile = path.join(previewDir(), `${slug}.log`);
    writeFileSync(logFile, `--- ${new Date().toISOString()} start ${slug} web :${webPort} api :${apiPort}\n`);
    if (!existsSync(path.join(GEN, slug))) return { ok: false, logTail: `gen-projects/${slug} does not exist` };
    const { child } = spawnGroup('bun', ['--cwd', path.join('gen-projects', slug), 'dev'], { cwd: REPO, log: logFile });
    const p: Preview = { slug, pid: child.pid!, webPort, apiPort, startedAt: Date.now(), lastSeen: Date.now() };
    this.running.set(slug, p);
    writeFileSync(path.join(previewDir(), `${slug}.json`), JSON.stringify(p));
    const timeout = opts.timeoutMs ?? 4 * 60_000;
    const stop = () => !!opts.stop?.() || !alive(p.pid);
    const ok = (await waitHttp(`http://localhost:${apiPort}/apis/v1/health`, timeout, stop)) && (await waitHttp(`http://localhost:${webPort}/`, timeout, stop));
    if (!ok) {
      const tail = this.logTail(slug);
      await this.stop(slug);
      return { ok: false, logTail: tail };
    }
    return { ok: true, logTail: '' };
  }

  async stop(slug: string) {
    const p = this.running.get(slug);
    if (!p) return;
    await killGroup(p.pid);
    this.forget(slug);
  }

  /** Restart a project's last passed build. */
  async wake(projectId: string, slug: string) {
    const job = await this.prisma.buildJob.findFirst({ where: { projectId, status: 'PASSED' }, orderBy: { number: 'desc' } });
    if (!job) return { ok: false, logTail: 'Nothing has been built yet' };
    if (this.isRunning(slug)) { this.touch(slug); return { ok: true, logTail: '' }; }
    return this.start(slug, job.webPort, job.apiPort);
  }

  logTail(slug: string, lines = 40) {
    try {
      return readFileSync(path.join(previewDir(), `${slug}.log`), 'utf8').split('\n').slice(-lines).join('\n');
    } catch {
      return '';
    }
  }
}
