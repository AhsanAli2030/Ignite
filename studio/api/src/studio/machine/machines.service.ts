/**
 * One E2B sandbox per project (docs/studio-e2b-guide.md), with STUDIO_RUNNER=e2b; otherwise nothing here runs and jobs
 * run on this computer as before.
 *
 *   acquire   when a job starts: the project's sandbox, resumed if paused (disk and memory as they were) or made from
 *             the template; its files sent; for an app, the data its owner last saved from the browser put in place,
 *             so the change is made to their data
 *   release   when the project's last job ends, in three steps, so the app on screen never stops:
 *             prepare   while its servers still run: its files brought back; for an app, its API built to JavaScript, its
 *                       database dumped by the running API, its website built for production (what the browser runtime loads)
 *             hand over the App tab starts the browser copy and switches to it (`handover`); or nobody is looking, or a few
 *                       minutes pass
 *             finish    its processes ended, the last files brought back, the sandbox paused (nothing billed while paused)
 *
 * Between jobs a project's app runs in its owner's browser (in the App tab, or /run/<project>), not in the sandbox.
 */
import { Injectable, Logger, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Sandbox } from 'e2b';
import { PrismaService } from '../../prisma/prisma.service';
import { REPO } from '../paths';
import { E2BMachine, SANDBOX_REPO } from './e2b-machine';
import { machineScope, runner, type Machine } from './machine';
import { BROWSER_FILES, browserFile, prebuildDir, RuntimeService, studioOriginEnv, webVersion } from '../runtime/runtime.service';
import { CODE_FILE, codeVersion } from './code-version';

export { runner };
/** (read when used: .env loads after the imports) */
const template = () => process.env.STUDIO_E2B_TEMPLATE || 'studio-builder';
/** A sandbox's session, renewed while a job runs (the free plan allows at most an hour at a time). */
const SESSION_MS = 55 * 60_000;
const RENEW_MS = 10 * 60_000;
const PULL_MS = 3000;

/** The project's machine, for code that has its slug but no job scope (a preview's address). */
const active = new Map<string, Machine>();
export const machineFor = (slug: string): Machine | undefined => active.get(slug);

/** An app keeps its data in a file database (PGlite): what lets it run in a browser. */
export function filedb(slug: string): boolean {
  const env = path.join(REPO, 'gen-projects', slug, 'api', '.env');
  return existsSync(env) && /^DATABASE_URL=["']?pglite:/m.test(readFileSync(env, 'utf8'));
}

/**
 * Where a finished project runs when nothing is working on it: with builds in sandboxes, in its owner's browser (a website,
 * or an app on the file database; an older app on MySQL keeps its server preview).
 */
export function runsInBrowser(kind: 'APP' | 'SITE', slug: string): boolean {
  return runner() === 'e2b' && !active.has(slug) && (kind === 'SITE' || filedb(slug));
}

/** How long a prepared sandbox waits for the App tab to switch to the browser copy before it is paused anyway. */
const HANDOVER_MS = 3 * 60_000;
/** Nobody has looked at the project for this long: it is paused as soon as it is prepared. */
const UNSEEN_MS = 60_000;

/** A project whose browser copy is being prepared (its sandbox still serves it), or ready to take over. */
const browser = new Map<string, { state: 'preparing' | 'ready'; at: number }>();
/** `at`: when it got there (a copy started before a later ready one is an older version). */
export const browserState = (slug: string): { state: 'preparing' | 'ready'; at: number } | null =>
  // (from the first second a sandbox serves a project that will run in the browser: its copy is on its way)
  browser.get(slug) ?? (kinds.has(slug) && active.has(slug) && (kinds.get(slug) === 'SITE' || filedb(slug)) ? { state: 'preparing', at: 0 } : null);
const kinds = new Map<string, 'APP' | 'SITE'>();
/** Tabs that still show the sandbox's app (a new tab opened before its own copy runs): when each last said so. */
const holds = new Map<string, number>();
/** (a tab says so every 10 s; one in the background may be late) */
const HOLD_MS = 35_000;
/** The last dump of each running app's database, and how long it counts as "now" for a copy starting in a browser. */
const dumped = new Map<string, { name: string; at: number }>();
const FRESH_DUMP_MS = 30_000;
/** When each project was last looked at (its view polls it). */
const seen = new Map<string, number>();
export const markSeen = (slug: string) => void seen.set(slug, Date.now());

interface Live {
  m: E2BMachine;
  refs: number;
  timers: NodeJS.Timeout[];
  kind: 'APP' | 'SITE';
  /** Any of the jobs that used it passed. */
  passed: boolean;
  /** The browser copy's parts (API build, website build) being made, or made, for the version the last job left. */
  prepared?: Promise<void>;
}

@Injectable()
export class MachinesService implements OnApplicationShutdown, OnModuleInit {
  private log = new Logger('Machines');
  private live = new Map<string, Live>();
  private starting = new Map<string, Promise<Live>>();
  private releasing = new Map<string, Promise<void>>();
  /** A prepared sandbox waiting for its hand-over: what ends the wait (the switch, a new job, the timeout). */
  private waiting = new Map<string, { live: Live; handed?: boolean; end: (why: 'handover' | 'job' | 'timeout') => void }>();

  constructor(private prisma: PrismaService, private runtime?: RuntimeService) {}

  onModuleInit() {
    this.log.log(runner() === 'e2b' ? `builds run in E2B sandboxes (template ${template()})${process.env.E2B_API_KEY ? '' : ', but E2B_API_KEY is not set'}` : 'builds run on this machine');
  }

  get enabled() {
    return runner() === 'e2b';
  }

  /** The project's sandbox for a job (null when jobs run on this computer). */
  async acquire(slug: string, jobId: string): Promise<Machine | null> {
    if (!this.enabled) return null;
    // a prepared sandbox still serving its app is taken back as it is (its servers keep running)
    const w = this.waiting.get(slug);
    if (w) {
      w.end('job');
      await this.releasing.get(slug);
    }
    // a sandbox being put away is paused first, then resumed for this job
    await this.releasing.get(slug);
    let l = this.live.get(slug);
    if (!l) {
      let p = this.starting.get(slug);
      if (!p) {
        p = this.open(slug).finally(() => this.starting.delete(slug));
        this.starting.set(slug, p);
      }
      l = await p;
    }
    l.refs++;
    l.prepared = undefined;   // (a job changes the app: what was prepared is an older version)
    l.m.add(`studio-data/jobs/${jobId}`);
    return l.m;
  }

  /**
   * A job just passed: the browser copy's parts are made now, beside what the job still does (its last pictures), not after it.
   * The hand-over then only waits for the database dump.
   */
  prepare(slug: string): void {
    const l = this.live.get(slug);
    if (!l || l.prepared || !(l.kind === 'SITE' || this.pglite(slug))) return;
    l.passed = true;
    l.prepared = this.makeReady(l, slug).catch((e: Error) => this.log.warn(`${slug}: preparing the browser copy: ${e.message}`));
  }

  private async makeReady(l: Live, slug: string): Promise<void> {
    await l.m.pull();
    if (l.kind === 'APP') await this.prepareRuntime(l.m, slug);
    // its packages bundled for the browser (once per set of packages: the shared one is usually there already)
    // (outside the job's scope: it is this computer's work)
    machineScope.exit(() => this.runtime?.buildKit(l.kind === 'SITE' ? 'site' : 'app', slug));
  }

  /** A tab still shows the sandbox's app: it is not paused under it. */
  hold(slug: string) {
    if (Date.now() - (holds.get(slug) ?? 0) > HOLD_MS && this.waiting.has(slug)) this.log.log(`${slug}: a tab still shows the sandbox's app: it is kept for it`);
    holds.set(slug, Date.now());
    markSeen(slug);
  }

  /** One more user of a machine already in use (a website's Build started by its Plan). */
  retain(slug: string, jobId?: string): boolean {
    const l = this.live.get(slug);
    if (l) l.refs++;
    if (l && jobId) { l.prepared = undefined; l.m.add(`studio-data/jobs/${jobId}`); }
    return !!l;
  }

  /** The App tab runs the browser copy now: the sandbox can stop. */
  handover(slug: string): boolean {
    const w = this.waiting.get(slug);
    if (!w) return false;
    if (!w.handed && Date.now() - (holds.get(slug) ?? 0) <= HOLD_MS) this.log.log(`${slug}: a browser copy took over; another tab still shows the sandbox's app, so it stays a moment`);
    w.handed = true;
    if (Date.now() - (holds.get(slug) ?? 0) > HOLD_MS) w.end('handover');   // (else when the tabs that hold it have switched: the wait's tick)
    return !!w;
  }

  /** The running app's database, dumped by its API (as it is this moment), into the runtime's saves; its name, or null. */
  async snapshot(slug: string): Promise<string | null> {
    const l = this.waiting.get(slug)?.live ?? this.live.get(slug);
    if (!l || l.kind !== 'APP' || !this.pglite(slug)) return null;
    // (the dump the hand-over was made ready with moments ago is this moment's)
    const last = dumped.get(slug);
    if (last && Date.now() - last.at < FRESH_DUMP_MS) return last.name;
    return this.dumpLive(l.m, slug, 'live');
  }

  async release(slug: string, o: { ok: boolean }): Promise<void> {
    const l = this.live.get(slug);
    if (!l) return;
    l.passed ||= o.ok;
    if (--l.refs > 0) return;
    l.timers.forEach(clearInterval);
    l.timers = [];
    this.live.delete(slug);
    const closing = this.close(slug, l).finally(() => this.releasing.delete(slug));
    this.releasing.set(slug, closing);
    return closing;
  }

  private async close(slug: string, l: Live, o: { now?: boolean } = {}): Promise<void> {
    const browserCopy = l.passed && (l.kind === 'SITE' || this.pglite(slug));
    let back = false;
    try {
      // prepare, while its servers still answer (the person keeps using the app)
      if (browserCopy && !o.now) {
        browser.set(slug, { state: 'preparing', at: Date.now() });
        await (l.prepared ??= this.makeReady(l, slug));
        if (l.kind === 'APP') await this.dumpLive(l.m, slug, 'build');
        browser.set(slug, { state: 'ready', at: Date.now() });
        back = (await this.waitForHandover(slug, l)) === 'job';
        if (back) {
          // a new job takes the sandbox as it is: it never stopped
          browser.delete(slug);
          this.keepInStep(slug, l);
          this.live.set(slug, l);
          return;
        }
      }
      await l.m.stopAll();
      await l.m.pull();
    } catch (e) {
      this.log.warn(`${slug}: ending the sandbox's job: ${(e as Error).message}`);
    } finally {
      if (!back) {
        l.m.closed = true;
        await l.m.sbx.pause().then(
          () => this.log.log(`${slug}: sandbox ${l.m.sbx.sandboxId} paused`),
          (e: Error) => this.log.warn(`${slug}: pausing the sandbox: ${e.message}`),
        );
        // only now is the project "in the browser": what that runs is here
        browser.delete(slug);
        active.delete(slug);
      }
    }
  }

  /** A prepared sandbox serves its app until the App tab switches, a job needs it, or nobody is looking / time is up. */
  private waitForHandover(slug: string, l: Live): Promise<'handover' | 'job' | 'timeout'> {
    return new Promise((resolve) => {
      const started = Date.now();
      const tick = setInterval(() => {
        const unseen = Date.now() - (seen.get(slug) ?? 0) > UNSEEN_MS;
        const held = Date.now() - (holds.get(slug) ?? 0) <= HOLD_MS;
        if (this.waiting.get(slug)?.handed && !held) end('handover');
        else if (unseen || Date.now() - started > HANDOVER_MS) end('timeout');
      }, 2000);
      // its session is kept alive while it waits
      const renew = setInterval(() => void l.m.sbx.setTimeout(SESSION_MS).catch(() => undefined), RENEW_MS);
      const end = (why: 'handover' | 'job' | 'timeout') => {
        if (!this.waiting.has(slug)) return;
        clearInterval(tick);
        clearInterval(renew);
        this.waiting.delete(slug);
        this.log.log(`${slug}: ${why === 'handover' ? 'the browser copy took over' : why === 'job' ? 'a new job takes the sandbox back' : 'nobody switched to the browser copy'} after ${Math.round((Date.now() - started) / 1000)} s`);
        resolve(why);
      };
      this.waiting.set(slug, { live: l, end });
    });
  }

  private pglite(slug: string): boolean {
    return filedb(slug);
  }

  private async open(slug: string): Promise<Live> {
    const project = await this.prisma.project.findUniqueOrThrow({ where: { slug }, select: { id: true, kind: true, sandboxId: true, jobs: { select: { id: true } } } });
    let sbx: Sandbox | null = null;
    let fresh = false;
    if (project.sandboxId) {
      try {
        const t0 = Date.now();
        sbx = await Sandbox.connect(project.sandboxId, { timeoutMs: SESSION_MS });
        this.log.log(`${slug}: sandbox ${sbx.sandboxId} resumed in ${Date.now() - t0} ms`);
        // made from older code (the template was rebuilt since): a new one runs this code; the project's files are all here
        const code = (await sbx.files.read(CODE_FILE).catch(() => '')).trim();
        if (code !== codeVersion(REPO)) {
          this.log.log(`${slug}: sandbox ${sbx.sandboxId} has older code (${code || 'unknown'}): replaced by a new one`);
          await sbx.kill().catch(() => undefined);
          sbx = null;
        }
      } catch (e) {
        this.log.warn(`${slug}: its sandbox ${project.sandboxId} could not be resumed (${(e as Error).message}): a new one`);
      }
    }
    if (!sbx) {
      const t0 = Date.now();
      sbx = await Sandbox.create(template(), {
        timeoutMs: SESSION_MS,
        // its app's address opens in the person's browser (the live preview of a build)
        network: { allowPublicTraffic: true },
        lifecycle: { onTimeout: 'pause' },
        metadata: { project: slug },
      });
      fresh = true;
      const code = (await sbx.files.read(CODE_FILE).catch(() => '')).trim();
      if (code !== codeVersion(REPO)) this.log.warn(`the ${template()} template's code (${code || 'unknown'}) is not this checkout's (${codeVersion(REPO)}): run bun run e2b:template`);
      await this.prisma.project.update({ where: { id: project.id }, data: { sandboxId: sbx.sandboxId } });
      this.log.log(`${slug}: sandbox ${sbx.sandboxId} made in ${Date.now() - t0} ms`);
    }
    const paths = new Set([`specs/${slug}`, `site-specs/${slug}`, `gen-projects/${slug}`, `gen-sites/${slug}`, `studio-data/assets/${slug}`, ...project.jobs.map((j) => `studio-data/jobs/${j.id}`)]);
    const pullOnly = new Set([`tools/modctl/test/app/.out/${slug}`, 'studio/design-library', `studio-data/runtime/projects/${slug}`]);
    const m = new E2BMachine(sbx, slug, paths, pullOnly);
    await m.init(fresh);
    if (fresh) await this.linkPackages(m, slug);
    else await m.stopAll(); // nothing of an earlier job keeps its ports, or the database about to be restored
    if (project.kind === 'APP') await this.restoreSaved(m, slug);
    const l: Live = { m, refs: 0, kind: project.kind, timers: [], passed: false };
    this.keepInStep(slug, l);
    this.live.set(slug, l);
    kinds.set(slug, project.kind);
    active.set(slug, m);
    return l;
  }

  /** While jobs use it: what this computer wrote goes (a Spec's end, which its Build waits for), what the sandbox made comes back; its session renewed. */
  private keepInStep(slug: string, l: Live) {
    let syncing = false;
    l.timers.push(setInterval(() => {
      if (syncing) return;
      syncing = true;
      void l.m.push().then(() => l.m.pull()).catch((e) => this.log.warn(`${slug}: sync: ${(e as Error).message}`)).finally(() => (syncing = false));
    }, PULL_MS));
    l.timers.push(setInterval(() => void l.m.sbx.setTimeout(SESSION_MS).catch(() => undefined), RENEW_MS));
  }

  /**
   * A project sent to a new sandbox comes without node_modules (never sent): an app's workspace is linked by `bun install`
   * (the template holds its packages, so nothing is downloaded); a website's node_modules is made again as the scaffold makes
   * it, links to the kit's packages (studio/builder/src/site/scaffold.ts linkPackages).
   */
  private async linkPackages(m: E2BMachine, slug: string) {
    const t0 = Date.now();
    if (existsSync(path.join(REPO, 'gen-projects', slug))) {
      await m.sbx.commands.run('bun install > /tmp/install.log 2>&1 || (tail -20 /tmp/install.log; exit 1)', { cwd: SANDBOX_REPO, timeoutMs: 600_000 });
    }
    if (existsSync(path.join(REPO, 'gen-sites', slug))) {
      const link = [
        "const { readdirSync, mkdirSync, rmSync, symlinkSync, realpathSync } = require('node:fs'); const path = require('node:path');",
        "const from = path.resolve('studio/sitekit/node_modules'); const to = path.resolve(process.argv[1], 'node_modules');",
        "rmSync(to, { recursive: true, force: true }); mkdirSync(to, { recursive: true });",
        "const link = (name, into) => { const target = path.join(into, path.basename(name)); symlinkSync(path.relative(path.dirname(target), realpathSync(path.join(from, name))), target); };",
        "for (const n of readdirSync(from)) { if (n.startsWith('@') || n === '.bin') { const sub = path.join(to, n); mkdirSync(sub, { recursive: true }); for (const k of readdirSync(path.join(from, n))) link(path.join(n, k), sub); } else link(n, to); }",
      ].join(' ');
      await m.sbx.commands.run(`node -e ${JSON.stringify(link)} gen-sites/${slug}`, { cwd: SANDBOX_REPO, timeoutMs: 120_000 });
    }
    this.log.log(`${slug}: packages linked in the new sandbox in ${Date.now() - t0} ms`);
  }

  /** The data the owner last saved from the browser (the runtime's newest save), made the sandbox's app database. */
  private async restoreSaved(m: E2BMachine, slug: string) {
    if (!this.pglite(slug)) return;
    const dir = path.join(REPO, 'studio-data', 'runtime', 'projects', slug, 'data');
    if (!existsSync(dir)) return;
    const saves = readdirSync(dir).filter((f) => f.endsWith('.tar.gz')).sort();
    const newest = saves[saves.length - 1];
    if (!newest) return;
    const marker = `${SANDBOX_REPO}/gen-projects/${slug}/api/.runtime-restored`;
    const had = await m.sbx.files.read(marker).catch(() => '');
    if (had.trim() === newest) return;
    const bytes = readFileSync(path.join(dir, newest));
    await m.sbx.files.write('/tmp/restore.tar.gz', bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    const code = [
      "const { PGlite } = await import('@electric-sql/pglite');",
      "const { readFileSync, rmSync } = await import('node:fs');",
      "rmSync('./pgdata', { recursive: true, force: true });",
      "const db = new PGlite('./pgdata', { loadDataDir: new Blob([readFileSync('/tmp/restore.tar.gz')]) }); await db.waitReady; await db.close();",
    ].join(' ');
    await m.sbx.commands.run(`bun -e ${JSON.stringify(code)} && rm -f /tmp/restore.tar.gz && echo ${JSON.stringify(newest)} > .runtime-restored`, { cwd: `${SANDBOX_REPO}/gen-projects/${slug}/api`, timeoutMs: 120_000 });
    this.log.log(`${slug}: the owner's saved data (${newest}) restored in the sandbox`);
  }

  /**
   * What the browser runtime loads, made where the app was built: its API built to JavaScript (dist) and its database dumped
   * into studio-data/runtime/projects/<slug>/data, then brought back.
   */
  private async prepareRuntime(m: E2BMachine, slug: string) {
    const api = `${SANDBOX_REPO}/gen-projects/${slug}/api`;
    const t0 = Date.now();
    // the API built to JavaScript beside the running one (its database stays open, the app keeps answering), and the website built
    // for production, both at once
    await Promise.all([
      m.sbx.commands.run('bun run build >/tmp/api-build.log 2>&1 || (tail -20 /tmp/api-build.log; exit 1)', { cwd: api, timeoutMs: 300_000 })
        .then(() => m.bring(`gen-projects/${slug}/api/dist`))   // (a pull leaves build output out)
        .catch((e: Error) => this.log.warn(`${slug}: preparing the browser runtime: ${e.message}`)),
      this.prebuildWeb(m, slug).catch((e: Error) => this.log.warn(`${slug}: its website is not built ahead (${e.message.slice(0, 300)}); it compiles in the browser`)),
    ]);
    this.log.log(`${slug}: its copy for the browser prepared in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }

  /**
   * The app's database dumped into the runtime's saves (studio-data/runtime/projects/<slug>/data) and brought here: by its running
   * API when it runs (the process that owns the database, so the app is never stopped for it: RUNTIME_DUMP_DIR in its preview's
   * environment), else from its folder. Its file name, or null.
   */
  private async dumpLive(m: E2BMachine, slug: string, label: 'build' | 'live'): Promise<string | null> {
    const api = `${SANDBOX_REPO}/gen-projects/${slug}/api`;
    const out = `${SANDBOX_REPO}/studio-data/runtime/projects/${slug}/data`;
    const name = `${new Date().toISOString().replace(/[:.]/g, '-')}-${label}.tar.gz`;
    const byApi = [
      `rm -f .runtime/dump.done; mkdir -p .runtime ${out}; touch .runtime/dump.request`,
      'for i in $(seq 120); do [ -f .runtime/dump.done ] && break; sleep 0.25; done',
      `[ -f .runtime/dump.done ] && ! grep -q '^error' .runtime/dump.done && cp .runtime/dump.tar.gz ${out}/${name} && echo ${JSON.stringify(name)} > .runtime-restored`,
    ].join('\n');
    // (exit 3: no API runs, so the folder is nobody's; an API that runs but doesn't answer is never bypassed: two processes on one
    // database folder broke it, 2026-12-08)
    const how = await m.sbx.commands.run(`pgrep -u user -f 'preview-api|dist/main|nest start' >/dev/null || exit 3\n${byApi}`, { cwd: api, timeoutMs: 60_000 })
      .then(() => 'api' as const, (e: { exitCode?: number }) => (e?.exitCode === 3 ? ('folder' as const) : ('failed' as const)));
    if (how === 'failed') { this.log.warn(`${slug}: its running API didn't dump its database`); return null; }
    if (how === 'folder') {
      const dump = [
        "const { PGlite } = await import('@electric-sql/pglite');",
        "const { writeFileSync, mkdirSync } = await import('node:fs');",
        `mkdirSync(${JSON.stringify(out)}, { recursive: true });`,
        "const db = new PGlite('./pgdata'); await db.waitReady;",
        "const blob = await db.dumpDataDir('gzip'); await db.close();",
        `writeFileSync(${JSON.stringify(`${out}/${name}`)}, Buffer.from(await blob.arrayBuffer()));`,
      ].join(' ');
      const r = await m.sbx.commands.run(`bun -e ${JSON.stringify(dump)} && echo ${JSON.stringify(name)} > .runtime-restored`, { cwd: api, timeoutMs: 120_000 }).catch((e) => e);
      if (r instanceof Error) { this.log.warn(`${slug}: its database couldn't be dumped: ${r.message}`); return null; }
    }
    // (brought here by itself: a pull lists every file of the project first)
    const bytes = await m.sbx.files.read(`${out}/${name}`, { format: 'bytes' });
    const dir = path.join(REPO, 'studio-data', 'runtime', 'projects', slug, 'data');
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, name), bytes);
    dumped.set(slug, { name, at: Date.now() });
    return name;
  }

  /**
   * The app's website built for production where its packages are (this computer has none of them), as runtime.service.ts
   * builds one here, and kept under this version of the files here.
   */
  private async prebuildWeb(m: E2BMachine, slug: string) {
    if (process.env.STUDIO_RUNTIME_PREBUILD === 'off') return;
    const web = path.join(REPO, 'gen-projects', slug, 'web');
    const version = webVersion(web);
    const out = prebuildDir(slug, version);
    if (existsSync(path.join(out, 'web', '.next', 'BUILD_ID'))) return;
    const t0 = Date.now();
    const aside = `studio-data/runtime-build/${slug}/web`; // outside what a pull brings
    const src = `${SANDBOX_REPO}/gen-projects/${slug}/web`;
    const dir = `${SANDBOX_REPO}/${aside}`;
    await m.sbx.commands.run(`rm -rf ${dir} && mkdir -p ${dir} && rsync -a --exclude node_modules --exclude .next --exclude '.env*' --exclude out --exclude .turbo --exclude .outbox ${src}/ ${dir}/ && ln -s ${src}/node_modules ${dir}/node_modules`, { timeoutMs: 120_000 });
    for (const rel of BROWSER_FILES) {
      const file = path.join(web, rel);
      if (existsSync(file)) await m.sbx.files.write(`${dir}/${rel}`, browserFile(rel, readFileSync(file, 'utf8')));
    }
    await m.sbx.commands.run('node_modules/.bin/next build --webpack > /tmp/web-build.log 2>&1 || (tail -15 /tmp/web-build.log; exit 1); rm -rf .next/cache && rm node_modules', {
      cwd: dir,
      envs: { NEXT_TELEMETRY_DISABLED: '1', NEXT_PUBLIC_API_URL: '', APP_API_PROXY: 'http://localhost:3001', NODE_OPTIONS: '--max-old-space-size=6144', ...studioOriginEnv() },
      timeoutMs: 600_000,
    });
    await m.bring(aside);
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    renameSync(path.join(REPO, aside), path.join(out, 'web'));
    for (const v of readdirSync(path.dirname(out))) if (v !== version && !v.endsWith('.building')) rmSync(path.join(path.dirname(out), v), { recursive: true, force: true });
    this.log.log(`${slug}: website built for the browser in its sandbox in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }

  async onApplicationShutdown() {
    // stopping: files back and paused, nothing prepared (the service has a minute at most)
    for (const w of this.waiting.values()) w.end('timeout');
    await Promise.all([...this.live].map(([slug, l]) => { l.passed = false; l.refs = 1; return this.release(slug, { ok: false }).catch(() => undefined); }));
    await Promise.all([...this.releasing.values()].map((p) => p.catch(() => undefined)));
  }
}
