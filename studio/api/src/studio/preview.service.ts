import { Injectable, Logger, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PrismaService } from '../prisma/prisma.service';
import { GEN, REPO, SNAP_ENTRY, SPECS, previewDir, shotsDir, thumbsDir } from './paths';
import { alive, killGroup, listening, spawnGroup, waitHttp } from './proc';

type Preview = { slug: string; pid: number; webPort: number; apiPort: number; startedAt: number; lastSeen: number };

const IDLE_MS = 30 * 60_000;
/** How long a port check stands (the project list polls every few seconds). */
const PROBE_MS = 3_000;
/** After a failed screenshot, don't try that app again for a while. */
const SNAP_RETRY_MS = 10 * 60_000;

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
  private readonly probes = new Map<number, { at: number; up: Promise<boolean> }>();
  private readonly snapping = new Set<string>();
  private readonly snapFailedAt = new Map<string, number>();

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

  /**
   * True when the app's web port answers, whoever started it: a preview Studio runs, or the app
   * started by hand (`bun --cwd gen-projects/<slug> dev`). Cached briefly per port.
   */
  reachable(port: number): Promise<boolean> {
    const hit = this.probes.get(port);
    if (hit && Date.now() - hit.at < PROBE_MS) return hit.up;
    const up = listening(port);
    this.probes.set(port, { at: Date.now(), up });
    return up;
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
    this.probes.delete(webPort);
    void this.snap(slug, webPort);
    return { ok: true, logTail: '' };
  }

  async stop(slug: string) {
    const p = this.running.get(slug);
    if (!p) return;
    await killGroup(p.pid);
    this.forget(slug);
    this.probes.delete(p.webPort);
  }

  /** Restart a project's last passed build. */
  async wake(projectId: string, slug: string) {
    const job = await this.prisma.buildJob.findFirst({ where: { projectId, status: 'PASSED' }, orderBy: { number: 'desc' } });
    if (!job) return { ok: false, logTail: 'Nothing has been built yet' };
    if (this.isRunning(slug)) { this.touch(slug); return { ok: true, logTail: '' }; }
    // Already up outside Studio (started by hand): starting it again would only collide on the ports.
    if (await this.reachable(job.webPort)) return { ok: true, logTail: '' };
    return this.start(slug, job.webPort, job.apiPort);
  }

  logTail(slug: string, lines = 40) {
    try {
      return readFileSync(path.join(previewDir(), `${slug}.log`), 'utf8').split('\n').slice(-lines).join('\n');
    } catch {
      return '';
    }
  }

  /* ---------- thumbnails ---------- */

  private snapFile(slug: string) {
    return path.join(thumbsDir(), `${slug}.png`);
  }

  /** Where a build's tour keeps its pictures: one PNG per page. */
  shotFile(slug: string, page: string) {
    return path.join(thumbsDir(), slug, `${page}.png`);
  }

  /**
   * The pages a tour photographs (at most 8, none with a [param]): each surface's home, each role's
   * landing page, the sign-in page, then others in manifest order — each with the demo account of the
   * person who would open it (none for public pages).
   */
  tourPlan(slug: string): { id: string; title: string; path: string; login?: { email: string; password: string } }[] {
    const read = (f: string) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
    const m = read(path.join(SPECS, slug, `${slug}.manifest.json`));
    const fe = m?.frontend;
    if (!fe?.pages) return [];
    const users = (read(path.join(SPECS, slug, 'seed', 'users.json'))?.users ?? []) as { email: string; password: string; role: string }[];
    const groups = (m.backend?.groups ?? {}) as Record<string, string>;
    const surfaces = (fe.surfaces ?? {}) as Record<string, { access?: string; home?: string }>;
    type P = { id: string; title?: string; path: string; surface?: string; roles?: string };
    const pages = (fe.pages as P[]).filter((p) => typeof p.path === 'string' && !p.path.includes('['));
    const byId = new Map(pages.map((p) => [p.id, p]));
    const chosen = new Map<string, string | null>(); // page → the role to see it as
    const add = (id: unknown, role: string | null = null) => {
      if (typeof id === 'string' && byId.has(id) && !chosen.has(id) && chosen.size < 8) chosen.set(id, role);
    };
    for (const s of Object.values(surfaces)) add(s.home);
    for (const [role, id] of Object.entries((fe.auth?.landing ?? {}) as Record<string, string>)) if (role !== '*' && !role.startsWith('@')) add(id, role);
    add(fe.auth?.signInPage);
    for (const p of pages) add(p.id);
    const userOf = (role: string) => users.find((u) => u.role === role);
    const expand = (expr: string): string[] => expr.split('|').map((t) => t.trim()).flatMap((t) => (t.startsWith('@') ? expand(groups[t.slice(1)] ?? '') : [t]));
    return [...chosen].map(([id, role]) => {
      const p = byId.get(id)!;
      const access = p.roles ?? surfaces[p.surface ?? '']?.access ?? 'public';
      const who = access === 'public' ? null : (role && userOf(role)) || expand(access).map(userOf).find(Boolean) || userOf('ADMIN');
      return { id, title: p.title?.replace(/\{[^}]*\}/g, '').trim() || id, path: p.path, ...(who ? { login: { email: who.email, password: who.password } } : {}) };
    });
  }

  /**
   * Photographs the running app's main pages (tourPlan) and reports each picture as it lands. The home
   * page's picture becomes the project's list thumbnail too. Never throws; stops after 2 minutes.
   */
  async tour(slug: string, webPort: number, apiPort: number, onShot: (s: { id: string; title: string; file: string }) => Promise<void>, stop?: () => boolean) {
    const plan = this.tourPlan(slug);
    if (!plan.length) return 0;
    const dir = path.join(thumbsDir(), slug);
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'tour.json');
    writeFileSync(file, JSON.stringify({ web: `http://localhost:${webPort}`, api: `http://localhost:${apiPort}`, outDir: dir, pages: plan.map(({ title: _t, ...p }) => p) }));
    let count = 0;
    const pending: Promise<void>[] = [];
    const run = spawnGroup('bun', [SNAP_ENTRY, '--tour', file], {
      cwd: REPO,
      env: process.env.STUDIO_CHROME ? { STUDIO_CHROME: process.env.STUDIO_CHROME } : {},
      onLine: (line) => {
        try {
          const shot = JSON.parse(line) as { id: string; file: string };
          const title = plan.find((p) => p.id === shot.id)?.title ?? shot.id;
          count++;
          pending.push(onShot({ id: shot.id, title, file: shot.file }).catch(() => undefined));
        } catch { /* not a picture line */ }
      },
      onErrLine: (l) => this.log.warn(`tour ${slug}: ${l.slice(0, 200)}`),
    });
    const timer = setInterval(() => { if (stop?.()) void killGroup(run.child.pid, 1000); }, 1000);
    const limit = setTimeout(() => void killGroup(run.child.pid, 1000), 120_000);
    try {
      await run.done;
      await Promise.all(pending);
    } finally {
      clearInterval(timer);
      clearTimeout(limit);
    }
    const home = plan[0] && this.shotFile(slug, plan[0].id);
    if (home && existsSync(home)) copyFileSync(home, this.snapFile(slug));
    return count;
  }

  /** True when Studio has its own screenshot of the app (not just the crawl's). */
  hasSnap(slug: string) {
    return existsSync(this.snapFile(slug));
  }

  /**
   * Takes a fresh screenshot of the running app's first page. One at a time per app; a failure
   * waits SNAP_RETRY_MS before the next try, so a broken app isn't hammered on every list poll.
   */
  async snap(slug: string, webPort: number) {
    if (this.snapping.has(slug) || Date.now() - (this.snapFailedAt.get(slug) ?? 0) < SNAP_RETRY_MS) return;
    this.snapping.add(slug);
    try {
      const err: string[] = [];
      const run = spawnGroup('bun', [SNAP_ENTRY, '--url', `http://localhost:${webPort}/`, '--out', this.snapFile(slug)], {
        cwd: REPO,
        env: process.env.STUDIO_CHROME ? { STUDIO_CHROME: process.env.STUDIO_CHROME } : {},
        onErrLine: (l) => { err.push(l); if (err.length > 5) err.shift(); },
      });
      const timer = setTimeout(() => void killGroup(run.child.pid, 1000), 90_000);
      const code = await run.done.finally(() => clearTimeout(timer));
      if (code === 0) this.snapFailedAt.delete(slug);
      else {
        this.snapFailedAt.set(slug, Date.now());
        this.log.warn(`screenshot of ${slug} failed (${code}): ${err.join(' | ').slice(0, 300)}`);
      }
    } finally {
      this.snapping.delete(slug);
    }
  }

  /**
   * The picture for a project's thumbnail: Studio's own screenshot, else the build crawl's desktop
   * shot of the home page (the anonymous one first), else any desktop shot. Null when there is none.
   */
  thumb(slug: string): { file: string; version: number } | null {
    const at = (file: string) => ({ file, version: Math.round(statSync(file).mtimeMs) });
    if (this.hasSnap(slug)) return at(this.snapFile(slug));
    const dir = shotsDir(slug, 'desktop');
    if (!existsSync(dir)) return null;
    const pngs = readdirSync(dir).filter((f) => f.endsWith('.png')).sort();
    const pick = pngs.find((f) => f === 'anonymous__home.png') ?? pngs.find((f) => f.endsWith('__home.png')) ?? pngs[0];
    return pick ? at(path.join(dir, pick)) : null;
  }
}
