/**
 * One E2B sandbox per project (docs/studio-e2b-guide.md), with STUDIO_RUNNER=e2b; otherwise nothing here runs and jobs
 * run on this computer as before.
 *
 *   acquire   when a job starts: the project's sandbox, resumed if paused (disk and memory as they were) or made from
 *             the template; its files sent; for an app, the data its owner last saved from the browser put in place,
 *             so the change is made to their data
 *   release   when the project's last job ends: its files brought back; for an app, its API built to JavaScript and its
 *             database dumped (what the browser runtime loads); then the sandbox paused (nothing billed while paused)
 *
 * Between jobs a project's app runs in its owner's browser (/run/<project>), not in the sandbox.
 */
import { Injectable, Logger, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Sandbox } from 'e2b';
import { PrismaService } from '../../prisma/prisma.service';
import { REPO } from '../paths';
import { E2BMachine, SANDBOX_REPO } from './e2b-machine';
import type { Machine } from './machine';
import { CODE_FILE, codeVersion } from './code-version';

/**
 * Where builds run, read when asked (not when this file is loaded: studio/api/.env is loaded after the imports, so a
 * value read at load time was always "local" on the server, 2026-12-01).
 */
export const runner = (): 'e2b' | 'local' => (process.env.STUDIO_RUNNER === 'e2b' ? 'e2b' : 'local');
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

interface Live {
  m: E2BMachine;
  refs: number;
  timers: NodeJS.Timeout[];
  kind: 'APP' | 'SITE';
}

@Injectable()
export class MachinesService implements OnApplicationShutdown, OnModuleInit {
  private log = new Logger('Machines');
  private live = new Map<string, Live>();
  private starting = new Map<string, Promise<Live>>();

  constructor(private prisma: PrismaService) {}

  onModuleInit() {
    this.log.log(runner() === 'e2b' ? `builds run in E2B sandboxes (template ${template()})${process.env.E2B_API_KEY ? '' : ', but E2B_API_KEY is not set'}` : 'builds run on this machine');
  }

  get enabled() {
    return runner() === 'e2b';
  }

  /** The project's sandbox for a job (null when jobs run on this computer). */
  async acquire(slug: string, jobId: string): Promise<Machine | null> {
    if (!this.enabled) return null;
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
    l.m.paths.add(`studio-data/jobs/${jobId}`);
    return l.m;
  }

  /** One more user of a machine already in use (a website's Build started by its Plan). */
  retain(slug: string): boolean {
    const l = this.live.get(slug);
    if (l) l.refs++;
    return !!l;
  }

  async release(slug: string, o: { ok: boolean }): Promise<void> {
    const l = this.live.get(slug);
    if (!l) return;
    if (--l.refs > 0) return;
    l.timers.forEach(clearInterval);
    this.live.delete(slug);
    active.delete(slug);
    try {
      await l.m.pull({ final: true });
      if (o.ok && l.kind === 'APP' && this.pglite(slug)) await this.prepareRuntime(l.m, slug);
      await l.m.sbx.pause();
      this.log.log(`${slug}: sandbox ${l.m.sbx.sandboxId} paused`);
    } catch (e) {
      this.log.warn(`${slug}: ending the sandbox's job: ${(e as Error).message}`);
    }
  }

  private pglite(slug: string): boolean {
    return filedb(slug);
  }

  private async open(slug: string): Promise<Live> {
    const project = await this.prisma.project.findUniqueOrThrow({ where: { slug }, select: { id: true, kind: true, sandboxId: true } });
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
    const paths = new Set([`specs/${slug}`, `site-specs/${slug}`, `gen-projects/${slug}`, `gen-sites/${slug}`, `studio-data/assets/${slug}`]);
    const pullOnly = new Set([`tools/modctl/test/app/.out/${slug}`, 'studio/design-library', `studio-data/runtime/projects/${slug}`]);
    const m = new E2BMachine(sbx, slug, paths, pullOnly);
    await m.init(fresh);
    if (fresh) await this.linkPackages(m, slug);
    if (project.kind === 'APP') await this.restoreSaved(m, slug);
    const l: Live = { m, refs: 0, kind: project.kind, timers: [] };
    l.timers.push(setInterval(() => void m.pull().catch((e) => this.log.warn(`${slug}: pull: ${(e as Error).message}`)), PULL_MS));
    l.timers.push(setInterval(() => void sbx!.setTimeout(SESSION_MS).catch(() => undefined), RENEW_MS));
    this.live.set(slug, l);
    active.set(slug, m);
    return l;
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
    const out = `${SANDBOX_REPO}/studio-data/runtime/projects/${slug}/data`;
    const name = `${new Date().toISOString().replace(/[:.]/g, '-')}-build.tar.gz`;
    const dump = [
      "const { PGlite } = await import('@electric-sql/pglite');",
      "const { writeFileSync, mkdirSync } = await import('node:fs');",
      `mkdirSync(${JSON.stringify(out)}, { recursive: true });`,
      "const db = new PGlite('./pgdata'); await db.waitReady;",
      "const blob = await db.dumpDataDir('gzip'); await db.close();",
      `writeFileSync(${JSON.stringify(`${out}/${name}`)}, Buffer.from(await blob.arrayBuffer()));`,
    ].join(' ');
    const r = await m.sbx.commands.run(`bun run build >/tmp/api-build.log 2>&1; bun -e ${JSON.stringify(dump)} && echo ${JSON.stringify(name)} > .runtime-restored`, { cwd: api, timeoutMs: 300_000 }).catch((e) => e);
    if (r instanceof Error) this.log.warn(`${slug}: preparing the browser runtime: ${r.message}`);
    // dist is never pulled with the rest (it is rebuilt often): bring it now
    m.pullOnly.add(`gen-projects/${slug}/api/dist`);
    await m.pull({ final: true });
    m.pullOnly.delete(`gen-projects/${slug}/api/dist`);
  }

  async onApplicationShutdown() {
    await Promise.all([...this.live.keys()].map((slug) => this.release(slug, { ok: false }).catch(() => undefined)));
  }
}
