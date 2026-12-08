import { Injectable, Logger, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { currentMachine, machineScope } from './machine/machine';
import { machineFor, runsInBrowser } from './machine/machines.service';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, renameSync, rmSync, statSync, statfsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PrismaService } from '../prisma/prisma.service';
import { GEN, GEN_SITES, PREVIEW_API_ENTRY, REPO, SNAP_ENTRY, previewDir, shotsDir, thumbsDir } from './paths';
import { alive, killGroup, listening, onMachine, spawnGroup, waitHttp } from './proc';
import { fileDb, isPacked, pack, unpack } from './app-storage';

/**
 * `pid`: the app's website (an older preview's, and a website's: the whole app); `apiPid`: its API, run apart (start); `slow`: that API started the old
 * way (nest), after the fast one didn't answer. `welcomed`: its home page photographed and its pages warmed since it started (welcome).
 */
type Preview = { slug: string; pid: number; apiPid?: number; slow?: boolean; webPort: number; apiPort: number; startedAt: number; lastSeen: number; welcomed?: boolean };

const IDLE_MS = 30 * 60_000;
/** How often the apps that are not running are looked at: their build caches removed, the long idle ones packed down (app-storage.ts). */
const TIDY_MS = 60 * 60_000;
/** A build cache changed this recently may belong to an app someone runs by hand (`bun --cwd gen-projects/<slug> dev`): left alone. */
const CACHE_FRESH_MS = 2 * 60 * 60_000;
/**
 * Below this much free disk (GB, `STUDIO_DISK_LOW_GB`), every build cache of an app or website that isn't running or building goes at once, checked
 * every minute: two app builds grew 4 GB of caches in minutes on the server and filled its disk between two hourly tidies (2026-12-03: ENOSPC, the API
 * crashed, and a brief couldn't be saved).
 */
const DISK_LOW_BYTES = (Number(process.env.STUDIO_DISK_LOW_GB) || 3) * 1024 ** 3;
const freeBytes = (dir: string) => { try { const f = statfsSync(dir); return f.bavail * f.bsize; } catch { return Infinity; } };
/**
 * After how many days without being opened a file-database app is packed down to its database, settings and spec
 * (STUDIO_KEEP_APP_DAYS; 0: as soon as it is found stopped). Unset: apps are never packed (a laptop).
 */
const keepDays = (): number | null => {
  const v = process.env.STUDIO_KEEP_APP_DAYS?.trim();
  return v !== undefined && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null;
};
/** How long a port check stands (the project list polls every few seconds). */
const PROBE_MS = 3_000;
/** After a failed screenshot, don't try that app again for a while. */
const SNAP_RETRY_MS = 10 * 60_000;
/**
 * How long the fast API (preview-api.ts) has to answer before it is started the old way (it boots in 1–7 s, 10–20 s on a busy machine; nest type-checks
 * for 20–101 s first). One that stops before it ever answered says so at once (it exits), so this is only for one that hangs: a build's first live round
 * rewrites the API while the one started at data.ready still boots, and that start again took it past 25 s (measured 2026-11-26: the build then ran on
 * nest, its app silent until the end).
 */
const FAST_API_MS = 90_000;

/**
 * The name people open Studio by: the host of STUDIO_WEB_URL (where Studio's web app runs), and this machine's own "localhost" when that is not set.
 * A preview is shown in a frame inside Studio's page, and a browser keeps an app's session cookie in a frame only when the frame is the same site as the
 * page around it: under another name the app's sign-in is answered and its cookie dropped. So a preview is served, and asked for, by the name Studio is.
 */
export function previewHost(): string {
  try {
    return new URL(process.env.STUDIO_WEB_URL?.trim() ?? '').hostname || 'localhost';
  } catch {
    return 'localhost';   // not set, or not an address
  }
}

/**
 * The address people open Studio by (scheme, host and port of STUDIO_WEB_URL, as a browser writes an origin), and nothing when that is not set or is not an address.
 * It is what a page in a frame is told to trust: a message from any other origin is not Studio's.
 */
export function studioOrigin(): string | undefined {
  try {
    const { origin } = new URL(process.env.STUDIO_WEB_URL?.trim() ?? '');
    return origin === 'null' ? undefined : origin;   // an address with no host (`arch.ts.net:3230` reads as a scheme) has no origin
  } catch {
    return undefined;   // not set, or not an address
  }
}

/**
 * The address a person opens a preview port by. STUDIO_PREVIEW_URL is the pattern for a deployed Studio, `{port}` standing for the port
 * (`https://p{port}.example.com`, served by the reverse proxy in deploy/Caddyfile); unset, it is this machine's way:
 * `http://<host of STUDIO_WEB_URL>:<port>`.
 */
export function previewUrl(port: number, slug?: string): string {
  // a project being built in its sandbox (STUDIO_RUNNER=e2b): the sandbox's own address for that port
  const m = slug ? machineFor(slug) : undefined;
  if (m) return m.url(port);
  const pattern = process.env.STUDIO_PREVIEW_URL?.trim();
  if (pattern && pattern.includes('{port}')) return pattern.replace(/\{port\}/g, String(port)).replace(/\/$/, '');
  return `http://${previewHost()}:${port}`;
}

/** The host name of a preview port as people open it (what `next dev` must be told it is opened by). */
function previewUrlHost(port: number): string {
  try {
    return new URL(previewUrl(port)).hostname;
  } catch {
    return previewHost();
  }
}

/**
 * What a preview's processes are told about where they run. `DEV_ALLOWED_ORIGINS`: the host `next dev` is opened by (it serves its dev resources to no host
 * it was not given, and the page then never comes to life). `NEXT_PUBLIC_STUDIO_ORIGIN`: the address Studio is opened by, which the app's bridge answers
 * (and no other page); without it the bridge answers only a Studio on this machine, and a Studio opened by another name takes the app for one built before the link.
 * It is left out when STUDIO_WEB_URL is not an address, and the bridge keeps that rule. `AUTH_COOKIE_PREFIX` (an app): a host's cookies are shared by all its
 * ports, so an app's session cookies carry its own name, and signing in to one preview does not replace Studio's session or another preview's.
 * With STUDIO_PREVIEW_URL set (a deployed Studio) an app is also told its public addresses: its website calls its API by `NEXT_PUBLIC_API_URL`, and its API
 * accepts calls from `APP_WEB_URL` (and from its own localhost port, which Studio's checks open). The environment wins over the app's .env files, so an app
 * made before the deploy needs no regenerating.
 */
export const previewEnv = (slug: string, kind: 'app' | 'site', ports: { webPort: number; apiPort?: number }): NodeJS.ProcessEnv => {
  const origin = studioOrigin();
  // in a sandbox, the app is opened (and calls its API) at the sandbox's addresses
  const m = currentMachine();
  if (m) {
    const web = m.url(ports.webPort);
    return {
      DEV_ALLOWED_ORIGINS: [previewHost(), new URL(web).hostname].join(','),
      ...(origin ? { NEXT_PUBLIC_STUDIO_ORIGIN: origin } : {}),
      ...(kind === 'app' ? { AUTH_COOKIE_PREFIX: `${slug}_` } : {}),
      // its API dumps its database on request (the hand-over to the browser copy, without stopping it)
      ...(kind === 'app' ? { RUNTIME_DUMP_DIR: '.runtime' } : {}),
      // its session cookies kept inside Studio's frame, which is another site than the sandbox's address (preview-preload.ts)
      ...(kind === 'app' ? { AUTH_COOKIE_FRAMED: '1' } : {}),
      // it may be framed by an isolated Studio (the App tab that runs the browser copy)
      STUDIO_FRAMED: '1',
      // its API on the web's own address (/apis, proxied inside the sandbox): the checks open it as localhost and the person at
      // the sandbox's address, and for both the session cookies are the page's own (two e2b.app addresses are two sites)
      ...(kind === 'app' && ports.apiPort ? { NEXT_PUBLIC_API_URL: '', APP_API_PROXY: `http://localhost:${ports.apiPort}`, APP_WEB_URL: `${web},http://localhost:${ports.webPort}` } : {}),
    };
  }
  const deployed = !!process.env.STUDIO_PREVIEW_URL?.trim();
  const hosts = new Set([previewHost(), previewUrlHost(ports.webPort)]);
  return {
    DEV_ALLOWED_ORIGINS: [...hosts].join(','),
    STUDIO_FRAMED: '1',
    ...(origin ? { NEXT_PUBLIC_STUDIO_ORIGIN: origin } : {}),
    ...(kind === 'app' ? { AUTH_COOKIE_PREFIX: `${slug}_` } : {}),
    ...(kind === 'app' && deployed && ports.apiPort
      ? { NEXT_PUBLIC_API_URL: previewUrl(ports.apiPort), APP_WEB_URL: `${previewUrl(ports.webPort)},http://localhost:${ports.webPort}` }
      : {}),
  };
};

/**
 * Runs generated apps for the Preview tab on the ports the build reserved: its website (`bun --cwd gen-projects/<slug>/web dev`) and its API
 * (preview-api.ts: under Bun, a few seconds to boot), as `bun --cwd gen-projects/<slug> dev` runs them but for the API's long type-check first. Previews stop after 30 idle minutes (lastSeen moves whenever Studio reads the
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
    // (a restart leaves the caches of the apps it stopped behind: looked at soon after start, then every hour)
    setTimeout(() => void this.tidy(), 60_000).unref();
    this.tidyTimer = setInterval(() => void this.tidy(), TIDY_MS);
  }

  private tidyTimer?: NodeJS.Timeout;
  private tidying = false;
  private readonly unpacking = new Map<string, Promise<void>>();

  /** When the app was last used through Studio (a file touched at each start, stop and visit); else when its database last changed. */
  private usedAt(slug: string): number {
    const at = (p: string) => { try { return statSync(p).mtimeMs; } catch { return 0; } };
    return Math.max(at(path.join(previewDir(), `${slug}.used`)), at(path.join(GEN, slug, 'api', 'pgdata')));
  }
  private used(slug: string) {
    try { writeFileSync(path.join(previewDir(), `${slug}.used`), ''); } catch { /* only a hint */ }
  }

  /** An app packed down while idle has its code made again, once, whoever asks first (a wake, a change, the browser runtime). */
  unpackFirst(slug: string): Promise<void> {
    if (!isPacked(slug)) return Promise.resolve();
    let p = this.unpacking.get(slug);
    if (!p) {
      p = unpack(slug).then((note) => { if (note) this.log.log(`${slug}: ${note}`); }).finally(() => this.unpacking.delete(slug));
      this.unpacking.set(slug, p);
    }
    return p;
  }

  /**
   * The apps that are not running: a build cache left behind goes (dropCache), and a file-database app nobody opened for
   * STUDIO_KEEP_APP_DAYS is packed down to its database, settings and spec. Never one with a preview or a job, and never one
   * that is being unpacked.
   */
  async tidy() {
    if (this.tidying) return;
    this.tidying = true;
    try {
      const days = keepDays();
      const busy = new Set((await this.prisma.buildJob.findMany({ where: { status: { in: ['QUEUED', 'RUNNING'] } }, select: { project: { select: { slug: true } } } })).map((j) => j.project.slug));
      for (const e of readdirSync(GEN, { withFileTypes: true })) {
        const slug = e.name;
        if (!e.isDirectory() || slug.startsWith('.') || this.running.has(slug) || busy.has(slug) || this.unpacking.has(slug)) continue;
        const cache = path.join(GEN, slug, 'web', '.next');
        if (existsSync(cache) && Date.now() - statSync(cache).mtimeMs > CACHE_FRESH_MS) this.dropCache(slug);
        if (days === null || !fileDb(slug) || isPacked(slug)) continue;
        if (Date.now() - this.usedAt(slug) < days * 86_400_000) continue;
        const r = await pack(slug).catch((err: Error) => ({ ok: false as const, why: err.message }));
        if (r.ok === true) this.log.log(`${slug}: packed down to its database, settings and spec (${(r.freed / 1048576).toFixed(0)} MB freed); it is made again when opened`);
        else if (r.ok === false && r.why !== 'packed already') this.log.warn(`${slug}: not packed: ${r.why}`);
      }
      // websites too: a site's cache is ~0.5 GB, made again in seconds when it starts
      for (const e of existsSync(GEN_SITES) ? readdirSync(GEN_SITES, { withFileTypes: true }) : []) {
        const slug = e.name;
        if (!e.isDirectory() || slug.startsWith('.') || this.running.has(slug) || busy.has(slug)) continue;
        const cache = path.join(GEN_SITES, slug, '.next');
        if (existsSync(cache) && Date.now() - statSync(cache).mtimeMs > CACHE_FRESH_MS) this.dropCache(slug);
      }
    } catch (e) {
      this.log.warn(`tidy: ${(e as Error).message}`);
    } finally {
      this.tidying = false;
    }
  }

  async onApplicationShutdown() {
    clearInterval(this.timer);
    clearInterval(this.tidyTimer);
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
    if (p) { p.lastSeen = Date.now(); this.used(slug); }
  }

  list() {
    return [...this.running.values()].filter((p) => alive(p.pid));
  }

  private forget(slug: string) {
    // (an app whose website stopped: its API goes with it)
    const p = this.running.get(slug);
    if (p?.apiPid && alive(p.apiPid)) void killGroup(p.apiPid);
    this.running.delete(slug);
    rmSync(path.join(previewDir(), `${slug}.json`), { force: true });
  }

  private lowSaid = 0;
  /** The disk is nearly full: the caches of everything not running or building go, whatever their age (DISK_LOW_BYTES). */
  private async spareDisk() {
    const free = freeBytes(GEN);
    if (free >= DISK_LOW_BYTES) return;
    const busy = new Set((await this.prisma.buildJob.findMany({ where: { status: { in: ['QUEUED', 'RUNNING'] } }, select: { project: { select: { slug: true } } } })).map((j) => j.project.slug));
    let dropped = 0;
    for (const root of [GEN, GEN_SITES]) {
      for (const e of existsSync(root) ? readdirSync(root, { withFileTypes: true }) : []) {
        if (!e.isDirectory() || e.name.startsWith('.') || this.running.has(e.name) || busy.has(e.name) || this.unpacking.has(e.name)) continue;
        if (this.dropCache(e.name)) dropped++;
      }
    }
    if (dropped || Date.now() - this.lowSaid > 10 * 60_000) {
      this.lowSaid = Date.now();
      this.log.warn(`the disk has ${(free / 1024 ** 3).toFixed(1)} GB free: ${dropped} build cache${dropped === 1 ? '' : 's'} of stopped apps and websites removed`);
    }
  }

  private async sweep() {
    await this.spareDisk().catch((e: Error) => this.log.warn(`disk check: ${e.message}`));
    for (const p of this.running.values()) {
      if (!alive(p.pid)) this.forget(p.slug);
      else if (Date.now() - p.lastSeen > IDLE_MS) {
        this.log.log(`stopping idle preview ${p.slug}`);
        await this.stop(p.slug);
        this.dropCache(p.slug);
      }
    }
  }

  /**
   * An app's Next.js build cache (`gen-projects/<slug>/web/.next`), removed once its preview has stopped for good (idle, or Stop on the admin page): the
   * next start compiles again, a few seconds slower. Kept, it grows to ~0.5–2 GB per app, and 140 GB of them across 326 apps filled the disk on
   * 2026-11-26 (a build then died of ENOSPC). A build's own stops and restarts keep it (they start again at once). A website's (`gen-sites/<slug>/.next`)
   * goes the same way. Whether one was removed.
   */
  dropCache(slug: string): boolean {
    if (this.running.has(slug)) return false;
    const web = [path.join(GEN, slug, 'web'), path.join(GEN_SITES, slug)].find((d) => existsSync(path.join(d, '.next')));
    if (!web) return false;
    const dir = path.join(web, '.next');
    try {
      // moved aside at once (a start right after finds no half-removed cache), then removed by a process of its own: a cache is thousands of
      // files (up to 2 GB), and removing them here would hold up every request this API is answering meanwhile. One an earlier removal
      // left behind (the machine was shut down under it) goes with it.
      const gone = `.next.gone-${Date.now()}`;
      renameSync(dir, path.join(web, gone));
      const left = readdirSync(web).filter((n) => n.startsWith('.next.gone-')).map((n) => path.join(web, n));
      spawn('rm', ['-rf', ...left], { detached: true, stdio: 'ignore' }).unref();
      this.log.log(`${slug}: its build cache removed (it stopped)`);
      return true;
    } catch (e) {
      this.log.warn(`${slug}: its build cache could not be removed: ${(e as Error).message}`);
      return false;
    }
  }

  /**
   * Starts (or restarts) the app and waits until its web and API answer. `welcome: false`: an app started before its pages are in
   * it (a build starts it once its Spec has loaded the data), or shown while they are written: its picture and warm-up wait for
   * `welcome`, after the build. `reuse` (ms): an app this service already runs on these ports (the build's own, started early) is kept
   * as it is when it answers within that time, and started again only when it doesn't. `answer`: what of its website is asked for to know
   * it answers (its home page by default: compiled by that first visit; the build's live window asks for ANSWER_ROUTE, a small file the
   * dev server serves at once, and opens its pages under its own cover).
   */
  async start(
    slug: string, webPort: number, apiPort: number,
    opts: { timeoutMs?: number; stop?: () => boolean; snap?: boolean; welcome?: boolean; reuse?: number; answer?: string } = {},
  ): Promise<{ ok: boolean; logTail: string }> {
    // (an app packed down while idle: its code is made again around its database first; not in a sandbox, which has its own copy)
    if (!currentMachine()) {
      try { await this.unpackFirst(slug); } catch (e) { return { ok: false, logTail: (e as Error).message }; }
    }
    this.used(slug);
    const was = opts.reuse ? this.running.get(slug) : undefined;
    if (was && alive(was.pid) && was.webPort === webPort && was.apiPort === apiPort) {
      if (await this.answers(webPort, apiPort, opts.reuse!, () => !!opts.stop?.() || !alive(was.pid), opts.answer)) {
        was.lastSeen = Date.now();
        this.probes.delete(webPort);
        if (opts.welcome !== false) this.welcome(slug);
        return { ok: true, logTail: '' };
      }
      // stopped while it was asked: not started again
      if (opts.stop?.()) return { ok: false, logTail: this.logTail(slug) };
    }
    await this.stop(slug);
    const logFile = path.join(previewDir(), `${slug}.log`);
    writeFileSync(logFile, `--- ${new Date().toISOString()} start ${slug} web :${webPort} api :${apiPort}\n`);
    // (on a machine the project is there, and may not have been pulled here yet)
    if (!currentMachine() && !existsSync(path.join(GEN, slug))) return { ok: false, logTail: `gen-projects/${slug} does not exist` };
    // its website and its API side by side, each its own group (the API reads api/.env from where it runs, as under `dev`)
    const env = previewEnv(slug, 'app', { webPort, apiPort });
    const web = spawnGroup('bun', ['--cwd', path.join('gen-projects', slug, 'web'), 'dev'], { cwd: REPO, log: logFile, env });
    const api = spawnGroup('bun', [PREVIEW_API_ENTRY], { cwd: path.join(GEN, slug, 'api'), log: logFile, env });
    const p: Preview = { slug, pid: web.child.pid!, apiPid: api.child.pid!, webPort, apiPort, startedAt: Date.now(), lastSeen: Date.now() };
    this.running.set(slug, p);
    this.save(p);
    const ms = opts.timeoutMs ?? 4 * 60_000;
    const stopped = () => !!opts.stop?.() || !alive(p.pid) || this.running.get(slug) !== p;
    const webUp = waitHttp(`http://localhost:${webPort}${opts.answer ?? '/'}`, ms, stopped);
    const ok = (await this.apiUp(p, logFile, ms, stopped)) && (await webUp);
    if (!ok) {
      const tail = this.logTail(slug);
      await this.stop(slug);
      return { ok: false, logTail: tail };
    }
    this.probes.delete(webPort);
    if (opts.welcome !== false) this.welcome(slug);
    return { ok: true, logTail: '' };
  }

  private save(p: Preview) {
    writeFileSync(path.join(previewDir(), `${p.slug}.json`), JSON.stringify(p));
  }

  /**
   * The app's API answers within `ms`: the fast one (preview-api.ts) within FAST_API_MS, else (it stopped, or is still silent) the old way, the API half of
   * the app's own `dev` (its Prisma client generated, then `nest start --watch`), for the rest of the time. Its website goes on compiling meanwhile.
   */
  private async apiUp(p: Preview, logFile: string, ms: number, stopped: () => boolean): Promise<boolean> {
    const health = `http://localhost:${p.apiPort}/apis/v1/health`;
    const until = Date.now() + ms;
    const t0 = Date.now();
    if (await waitHttp(health, Math.min(ms, FAST_API_MS), () => stopped() || !alive(p.apiPid))) {
      this.log.log(`${p.slug}: API answering in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      return true;
    }
    if (stopped()) return false;
    this.log.warn(`${p.slug}: the fast API ${alive(p.apiPid) ? `didn't answer in ${FAST_API_MS / 1000} s` : 'stopped'}: started with nest instead`);
    await killGroup(p.apiPid, 2000);
    const slow = spawnGroup('sh', ['-c', 'bun run prisma:generate && bun run start:dev'], { cwd: path.join(GEN, p.slug, 'api'), log: logFile, env: previewEnv(p.slug, 'app', { webPort: p.webPort, apiPort: p.apiPort }) });
    p.apiPid = slow.child.pid!;
    p.slow = true;
    this.save(p);
    return waitHttp(health, Math.max(0, until - Date.now()), () => stopped() || !alive(p.apiPid));
  }

  /** The app's API and website both answer within `ms`, waited for side by side (the home page, or `route`, compiles while the API starts). */
  private async answers(webPort: number, apiPort: number, ms: number, stop: () => boolean, route = '/'): Promise<boolean> {
    const [apiUp, webUp] = await Promise.all([waitHttp(`http://localhost:${apiPort}/apis/v1/health`, ms, stop), waitHttp(`http://localhost:${webPort}${route}`, ms, stop)]);
    return apiUp && webUp;
  }

  /**
   * What follows an app's first answer, once per start: its home page photographed for the project list, and every page opened
   * once (warm). An app started before its pages were in it is welcomed when they are (its build's build.live).
   */
  welcome(slug: string) {
    const p = this.running.get(slug);
    if (!p || p.welcomed || !alive(p.pid)) return;
    p.welcomed = true;
    void this.snap(slug, p.webPort);
    void this.warm(slug, p.webPort);
  }

  /**
   * Every page of the app opened once in the background, three at a time, as soon as it answers: the dev server
   * compiles a page on its first visit (3–10 s each), so the person's first clicks, and the check after Ready, find
   * them compiled. A record's page is opened with a made-up id: the page compiles all the same.
   */
  private async warm(slug: string, webPort: number) {
    let paths: string[] = [];
    try {
      const m = JSON.parse(readFileSync(path.join(REPO, 'specs', slug, `${slug}.manifest.json`), 'utf8')) as { frontend?: { pages?: { path?: string }[] } };
      paths = [...new Set((m.frontend?.pages ?? []).map((p) => p.path).filter((p): p is string => typeof p === 'string' && p !== '/').map((p) => p.replace(/\[[^\]]+\]/g, '0')))];
    } catch {
      return;
    }
    await this.warmPaths(slug, paths, 3);
  }

  /**
   * These addresses of a running app opened once in the background, in the order given, `at` a time (each a plain GET, its body read and
   * dropped): the dev server compiles a page on its first visit, so whoever opens it next finds it compiled. Over when the app stops.
   */
  async warmPaths(slug: string, paths: readonly string[], at = 2): Promise<void> {
    const p = this.running.get(slug);
    if (!p) return;
    const queue = [...paths];
    const one = async () => {
      for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
        if (this.running.get(slug) !== p) return;
        await fetch(onMachine(`http://localhost:${p.webPort}${next}`), { signal: AbortSignal.timeout(60_000) }).then((r) => r.arrayBuffer()).catch(() => undefined);
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, at) }, one));
  }

  /**
   * Starts (or restarts) a website: one Next.js dev server in gen-sites/<slug>, on its web port only. STUDIO_PREVIEW
   * keeps its forms from sending real email: every message stays in the site's outbox (the Inbox).
   */
  /**
   * `answer`: what must answer for the site to count as up (its home page by default). The live view of a build asks for `/robots.txt`: it answers as soon
   * as the server does, while the home page is compiled again at every section a writer saves (2026-12-02: the build's site took 108 s to "start").
   */
  async startSite(slug: string, webPort: number, opts: { timeoutMs?: number; stop?: () => boolean; snap?: boolean; answer?: string } = {}): Promise<{ ok: boolean; logTail: string }> {
    await this.stop(slug);
    const logFile = path.join(previewDir(), `${slug}.log`);
    writeFileSync(logFile, `--- ${new Date().toISOString()} start site ${slug} web :${webPort}\n`);
    if (!currentMachine() && !existsSync(path.join(GEN_SITES, slug))) return { ok: false, logTail: `gen-sites/${slug} does not exist` };
    // (a machine's ports are only this project's: what answers there is the server just stopped, on its way out)
    if (!currentMachine() && await listening(webPort)) return { ok: false, logTail: `Something else is already using port ${webPort}.` };
    const { child } = spawnGroup('bun', ['--cwd', path.join('gen-sites', slug), 'dev'], { cwd: REPO, log: logFile, env: { STUDIO_PREVIEW: '1', ...previewEnv(slug, 'site', { webPort }) } });
    const p: Preview = { slug, pid: child.pid!, webPort, apiPort: 0, startedAt: Date.now(), lastSeen: Date.now() };
    this.running.set(slug, p);
    writeFileSync(path.join(previewDir(), `${slug}.json`), JSON.stringify(p));
    const stop = () => !!opts.stop?.() || !alive(p.pid);
    const ok = await waitHttp(`http://localhost:${webPort}${opts.answer ?? '/'}`, opts.timeoutMs ?? 4 * 60_000, stop);
    if (!ok) {
      const tail = this.logTail(slug);
      await this.stop(slug);
      return { ok: false, logTail: tail };
    }
    this.probes.delete(webPort);
    if (opts.snap !== false) void this.snap(slug, webPort);
    return { ok: true, logTail: '' };
  }

  async stop(slug: string) {
    const p = this.running.get(slug);
    if (!p) return;
    this.used(slug);
    await Promise.all([killGroup(p.pid), killGroup(p.apiPid)]);
    this.forget(slug);
    this.probes.delete(p.webPort);
  }

  /** Restart a project's last passed build. */
  async wake(projectId: string, slug: string, kind: 'APP' | 'SITE' = 'APP') {
    const job = await this.prisma.buildJob.findFirst({ where: { projectId, status: 'PASSED' }, orderBy: { number: 'desc' } });
    if (!job) return { ok: false, logTail: 'Nothing has been built yet' };
    if (this.isRunning(slug)) { this.touch(slug); return { ok: true, logTail: '' }; }
    // builds in sandboxes: a job's preview starts in its sandbox; between jobs the project runs in the person's browser,
    // never as servers on this one
    const m = machineFor(slug);
    if (m) return machineScope.run(m, () => (kind === 'SITE' ? this.startSite(slug, job.webPort) : this.start(slug, job.webPort, job.apiPort)));
    if (runsInBrowser(kind, slug)) return { ok: false, logTail: 'This project runs in your browser: use “Run in your browser”.' };
    // Already up outside Studio (started by hand): starting it again would only collide on the ports.
    if (await this.reachable(job.webPort)) return { ok: true, logTail: '' };
    return kind === 'SITE' ? this.startSite(slug, job.webPort) : this.start(slug, job.webPort, job.apiPort);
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

  /** Where an earlier build's tour kept its pictures (one PNG per page): old builds still show them. */
  shotFile(slug: string, page: string) {
    return path.join(thumbsDir(), slug, `${page}.png`);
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
