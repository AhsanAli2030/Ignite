/**
 * The browser runtime (docs/superpowers/specs/2026-11-30-studio-browser-runtime-architecture-design.md, Phase 2): a
 * generated app or website runs in its owner's browser, in a WebContainer, instead of on this server. This service gives
 * that page what it mounts:
 *
 *   kit      the packages, as WebContainer snapshots built once per set of dependencies (studio/builder/src/runtime/kit-build.ts),
 *            shared by every project with the same package lists
 *   tree     the project's own files: an app's web source and its API built to JavaScript; a website's source
 *   data     an app's database as a file (PGlite's dump), saved back by the page, so the app comes back as it was left
 *
 * Only file-database apps (`pglite:` in api/.env, `app:create --db=pglite`) and websites can run this way; a MySQL app
 * keeps its server preview.
 */
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { DATA, GEN, GEN_SITES, BUILDER_DIR, REPO } from '../paths';
import { spawnGroup } from '../proc';

const run = promisify(execFile);

export const RUNTIME = path.join(DATA, 'runtime');
const KITS = path.join(RUNTIME, 'kits');
const KIT_BUILD_ENTRY = path.join(BUILDER_DIR, 'src', 'runtime', 'kit-build.ts');
/** Saved databases kept per project (the newest is loaded). */
const KEEP_SAVES = 5;
const SKIP = new Set(['node_modules', '.next', '.env.local', '.outbox', 'out', 'pgdata', '.turbo']);
const isText = (name: string, buf: Buffer) =>
  /\.(tsx?|jsx?|mjs|cjs|json|css|md|txt|svg|html|xml|yml|yaml|prisma|sql)$|^\.env$|^[^.]+$/.test(name) && !buf.includes(0);

export type RuntimeKind = 'app' | 'site';
export interface FileTree {
  [name: string]: { directory: FileTree } | { file: { contents: string } | { b64: string } };
}

export interface RuntimeManifest {
  kind: RuntimeKind;
  /** null: this project can't run in the browser, and why. */
  unsupported: string | null;
  kit: string;
  /** The kit's chunks per folder, when it is built. */
  chunks: Record<string, { file: string; bytes: number; gz: number }[]> | null;
  building: boolean;
  buildError: string | null;
  hasSave: boolean;
}

@Injectable()
export class RuntimeService {
  private log = new Logger('Runtime');
  private building = new Map<string, Promise<void>>();
  /** Kits are built one at a time: each takes about 3 GB of memory (two at once would not fit a small server). */
  private queue: Promise<unknown> = Promise.resolve();
  private errors = new Map<string, string>();
  private dumping = new Map<string, Promise<string>>();

  /** Where a project's files are, and which package lists make its kit. */
  private layout(kind: RuntimeKind, slug: string) {
    if (kind === 'site') {
      const root = path.join(GEN_SITES, slug);
      return { root, pkgs: { site: path.join(root, 'package.json') } as Record<string, string>, omitDev: [] as string[] };
    }
    const root = path.join(GEN, slug);
    return { root, pkgs: { web: path.join(root, 'web', 'package.json'), api: path.join(root, 'api', 'package.json') } as Record<string, string>, omitDev: ['api'] };
  }

  /** Why this project can't run in a browser, or null. */
  private unsupported(kind: RuntimeKind, slug: string): string | null {
    const { root, pkgs } = this.layout(kind, slug);
    if (!fs.existsSync(root)) return kind === 'site' ? 'This website has not been built yet.' : 'This app has not been built yet.';
    for (const p of Object.values(pkgs)) if (!fs.existsSync(p)) return 'This project is missing its package list.';
    if (kind === 'app') {
      const env = path.join(root, 'api', '.env');
      const url = fs.existsSync(env) ? /^DATABASE_URL=["']?([^"'\s]+)/m.exec(fs.readFileSync(env, 'utf8'))?.[1] ?? '' : '';
      if (!url.startsWith('pglite:')) return 'This app keeps its data in a MySQL server, so it runs in the server preview. Apps made with a file database run in the browser.';
    }
    return null;
  }

  /** The kit's name: what its packages are (the dependency lists), so projects with the same lists share one. */
  kitKey(kind: RuntimeKind, slug: string): string {
    const { pkgs, omitDev } = this.layout(kind, slug);
    const h = createHash('sha256').update('kit-v1\0');
    for (const [name, file] of Object.entries(pkgs).sort()) {
      const pkg = JSON.parse(fs.readFileSync(file, 'utf8')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
      const deps = { ...pkg.dependencies, ...(omitDev.includes(name) ? {} : pkg.devDependencies) };
      h.update(name).update('\0').update(JSON.stringify(Object.entries(deps).sort())).update('\0');
    }
    return h.digest('hex').slice(0, 16);
  }

  manifest(kind: RuntimeKind, slug: string): RuntimeManifest {
    const unsupported = this.unsupported(kind, slug);
    if (unsupported) return { kind, unsupported, kit: '', chunks: null, building: false, buildError: null, hasSave: false };
    const kit = this.kitKey(kind, slug);
    const file = path.join(KITS, kit, 'kit.json');
    const chunks = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as { dirs: RuntimeManifest['chunks'] }).dirs : null;
    return { kind, unsupported: null, kit, chunks, building: this.building.has(kit), buildError: this.errors.get(kit) ?? null, hasSave: !!this.latestSave(slug) };
  }

  /** Build the project's kit when it has none (one kit at a time, the others wait their turn; a few minutes, once). */
  buildKit(kind: RuntimeKind, slug: string): RuntimeManifest {
    const m = this.manifest(kind, slug);
    if (m.unsupported) throw new BadRequestException(m.unsupported);
    if (m.chunks || m.building) return m;
    const { pkgs, omitDev } = this.layout(kind, slug);
    const out = path.join(KITS, m.kit);
    fs.mkdirSync(out, { recursive: true });
    const args = [KIT_BUILD_ENTRY, '--out', out, ...Object.entries(pkgs).flatMap(([n, f]) => ['--dir', `${n}=${f}`]), ...omitDev.flatMap((n) => ['--omit-dev', n])];
    this.errors.delete(m.kit);
    const turn = this.queue.then(() => spawnGroup('bun', args, { cwd: REPO, log: path.join(out, 'build.log'), env: { STUDIO_CHROME: process.env.STUDIO_CHROME ?? '' } }).done);
    this.queue = turn.catch(() => undefined);
    const p = turn
      .then((code) => {
        if (code !== 0) {
          const tail = fs.existsSync(path.join(out, 'build.log')) ? fs.readFileSync(path.join(out, 'build.log'), 'utf8').trim().split('\n').slice(-3).join(' ') : '';
          this.errors.set(m.kit, `The packages couldn't be prepared (${tail || `exit ${code}`}).`);
        }
      })
      .finally(() => this.building.delete(m.kit));
    this.building.set(m.kit, p);
    this.log.log(`kit ${m.kit}: building for ${kind} ${slug}`);
    return { ...m, building: true };
  }

  /** A chunk of a kit (its gzip when asked and present). Names are checked: only a kit's own files. */
  kitFile(kit: string, file: string): string {
    if (!/^[0-9a-f]{16}$/.test(kit) || !/^\w+\.\d+\.bin(\.gz)?$/.test(file)) throw new NotFoundException();
    const p = path.join(KITS, kit, file);
    if (!fs.existsSync(p)) throw new NotFoundException();
    return p;
  }

  private walk(dir: string, skip: (name: string, rel: string) => boolean, rel = ''): FileTree {
    const tree: FileTree = {};
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (skip(e.name, r)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) tree[e.name] = { directory: this.walk(p, skip, r) };
      else if (e.isFile()) {
        const buf = fs.readFileSync(p);
        tree[e.name] = { file: isText(e.name, buf) ? { contents: buf.toString('utf8') } : { b64: buf.toString('base64') } };
      }
    }
    return tree;
  }

  /** The newest time any file under `dir` (TypeScript sources) changed. */
  private newest(dir: string): number {
    let t = 0;
    for (const f of fs.readdirSync(dir, { recursive: true }) as string[]) if (f.endsWith('.ts')) t = Math.max(t, fs.statSync(path.join(dir, f)).mtimeMs);
    return t;
  }

  /** The project's own files, as the page mounts them. An app's API is built to JavaScript first when its sources are newer. */
  async tree(kind: RuntimeKind, slug: string): Promise<FileTree> {
    const why = this.unsupported(kind, slug);
    if (why) throw new BadRequestException(why);
    const { root } = this.layout(kind, slug);
    if (kind === 'site') return this.walk(root, (n) => SKIP.has(n) || n.startsWith('.env'));

    const api = path.join(root, 'api');
    const main = path.join(api, 'dist', 'main.js');
    if (process.env.STUDIO_RUNNER === 'e2b') {
      if (!fs.existsSync(main)) throw new BadRequestException('This app is still being prepared for the browser. Try again when its build has finished.');
    } else if (!fs.existsSync(main) || fs.statSync(main).mtimeMs < this.newest(path.join(api, 'src'))) {
      this.log.log(`${slug}: building the API for the browser runtime …`);
      await run('bun', ['run', 'build'], { cwd: api, maxBuffer: 32 * 1048576 });
    }
    const web = this.walk(path.join(root, 'web'), (n) => SKIP.has(n) || n === '.env');
    // its API answers on the web's own address inside the container (/apis → the API's port): one origin, so its
    // session cookies and calls work as in a deployment
    const cfg = web['next.config.ts'];
    if (cfg && 'file' in cfg && 'contents' in cfg.file) {
      const marker = 'const nextConfig: NextConfig = {';
      if (cfg.file.contents.includes(marker)) {
        cfg.file.contents = cfg.file.contents.replace(marker, `${marker}\n  async rewrites() { return process.env.APP_API_PROXY ? [{ source: '/apis/:path*', destination: \`\${process.env.APP_API_PROXY}/apis/:path*\` }] : []; },`);
      }
    }
    const apiTree: FileTree = {
      'package.json': { file: { contents: fs.readFileSync(path.join(api, 'package.json'), 'utf8') } },
      '.env': { file: { contents: fs.readFileSync(path.join(api, '.env'), 'utf8') } },
      dist: { directory: this.walk(path.join(api, 'dist'), (n) => n.endsWith('.map') || n.endsWith('.d.ts') || n.endsWith('.tsbuildinfo')) },
    };
    return { web: { directory: web }, api: { directory: apiTree } };
  }

  private savesDir(slug: string) {
    return path.join(RUNTIME, 'projects', slug, 'data');
  }

  private latestSave(slug: string): string | null {
    const dir = this.savesDir(slug);
    if (!fs.existsSync(dir)) return null;
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.tar.gz')).sort();
    return files.length ? path.join(dir, files[files.length - 1]) : null;
  }

  /**
   * The app's database as a file: the newest save from a browser, else its build's database (api/pgdata) dumped once.
   * The dump runs in a child process from the app's api folder, where PGlite resolves.
   */
  async data(slug: string): Promise<string> {
    const why = this.unsupported('app', slug);
    if (why) throw new BadRequestException(why);
    const saved = this.latestSave(slug);
    if (saved) return saved;
    const pending = this.dumping.get(slug);
    if (pending) return pending;
    const api = path.join(GEN, slug, 'api');
    const out = path.join(this.savesDir(slug), `${new Date().toISOString().replace(/[:.]/g, '-')}-build.tar.gz`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const code = [
      "const { PGlite } = await import('@electric-sql/pglite');",
      "const { writeFileSync } = await import('node:fs');",
      "const db = new PGlite('./pgdata'); await db.waitReady;",
      "const blob = await db.dumpDataDir('gzip'); await db.close();",
      `writeFileSync(${JSON.stringify(out)}, Buffer.from(await blob.arrayBuffer()));`,
    ].join('\n');
    const p = run('bun', ['-e', code], { cwd: api })
      .then(() => out)
      .finally(() => this.dumping.delete(slug));
    this.dumping.set(slug, p);
    return p;
  }

  /** A database file saved by the page (PGlite's gzip dump). The last few are kept. */
  save(slug: string, body: Buffer): { savedAt: string; bytes: number } {
    const why = this.unsupported('app', slug);
    if (why) throw new BadRequestException(why);
    if (body.length < 18 || body[0] !== 0x1f || body[1] !== 0x8b) throw new BadRequestException('Not a database file');
    const dir = this.savesDir(slug);
    fs.mkdirSync(dir, { recursive: true });
    const savedAt = new Date().toISOString();
    fs.writeFileSync(path.join(dir, `${savedAt.replace(/[:.]/g, '-')}.tar.gz`), body);
    const all = fs.readdirSync(dir).filter((f) => f.endsWith('.tar.gz')).sort();
    for (const f of all.slice(0, Math.max(0, all.length - KEEP_SAVES))) fs.rmSync(path.join(dir, f), { force: true });
    return { savedAt, bytes: body.length };
  }
}
