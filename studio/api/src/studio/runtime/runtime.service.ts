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
import { runner } from '../machine/machine';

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

type Deps = Record<string, string>;
const depsOf = (file: string, dev = true): Deps => {
  const p = JSON.parse(fs.readFileSync(file, 'utf8')) as { dependencies?: Deps; devDependencies?: Deps };
  return { ...p.dependencies, ...(dev ? p.devDependencies : {}) };
};

/**
 * Every package a generated app can have: the base project's (apps/web, apps/api), the ones the generator adds to every app
 * (tools/modctl/src/commands/project.ts WEB_PACKAGES), and the optional ones an app's elements bring (tools/modctl/src/app/engines.ts),
 * read from those sources (Studio's API can't import the generator).
 */
function allAppPackages(): { web: Deps; api: Deps } {
  const text = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');
  const pairs = (body: string): Deps => Object.fromEntries([...body.matchAll(/(?:'([^']+)'|([\w$-]+))\s*:\s*'([^']+)'/g)].map((m) => [m[1] ?? m[2], m[3]]));
  const web: Deps = { ...depsOf(path.join(REPO, 'apps', 'web', 'package.json')) };
  const api: Deps = { ...depsOf(path.join(REPO, 'apps', 'api', 'package.json'), false) };
  Object.assign(web, pairs(/WEB_PACKAGES[^=]*=\s*\{([^}]*)\}/.exec(text('tools/modctl/src/commands/project.ts'))?.[1] ?? ''));
  for (const m of text('tools/modctl/src/app/engines.ts').matchAll(/\b(web|api)\s*:\s*\{([^}]*)\}/g)) Object.assign(m[1] === 'web' ? web : api, pairs(m[2]));
  return { web, api };
}

/**
 * The package lists of the bundle every app shares (written once under the runtime folder), when this app's packages are all in it
 * at the same versions; else null (an app made from an older base project has its own bundle, as before). One bundle for every
 * app means a new app has nothing to wait for: it is made once, when Studio starts.
 */
export function sharedAppKit(own?: { web: string; api: string }): { web: string; api: string } | null {
  try {
    const all = allAppPackages();
    const fits = (mine: Deps, set: Deps) => Object.entries(mine).every(([k, v]) => set[k] === v);
    if (own && (!fits(depsOf(own.web), all.web) || !fits(depsOf(own.api, false), all.api))) return null;
    const dir = path.join(RUNTIME, 'kit-src', createHash('sha256').update(JSON.stringify([all.web, all.api])).digest('hex').slice(0, 12));
    const out = { web: path.join(dir, 'web', 'package.json'), api: path.join(dir, 'api', 'package.json') };
    if (!fs.existsSync(out.api)) {
      for (const [name, deps] of [['web', all.web], ['api', all.api]] as const) {
        fs.mkdirSync(path.join(dir, name), { recursive: true });
        fs.writeFileSync(path.join(dir, name, 'package.json'), JSON.stringify({ name: `studio-kit-${name}`, private: true, dependencies: deps }, null, 2));
      }
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * The address Studio is opened by, for a website built for the browser: its bridge answers only that page (the App tab that
 * frames it). Baked in when it is built, so it is part of its version.
 */
export function studioOriginEnv(): Record<string, string> {
  try {
    const { origin } = new URL(process.env.STUDIO_WEB_URL?.trim() ?? '');
    return origin && origin !== 'null' ? { NEXT_PUBLIC_STUDIO_ORIGIN: origin } : {};
  } catch {
    return {};
  }
}

/** This version of a web side's files (names, sizes and times, not their bytes: cheap enough to ask on every visit). */
export function webVersion(dir: string, legacy = false): string {
  // (legacy: as it was named before Studio's address was built in; such a build works, without the bridge, until the next one)
  const h = legacy ? createHash('sha256').update('prebuild-v2\0') : createHash('sha256').update('prebuild-v3\0').update(studioOriginEnv().NEXT_PUBLIC_STUDIO_ORIGIN ?? '').update('\0');
  const visit = (d: string, rel: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (SKIP.has(e.name) || e.name.startsWith('.env')) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      const p = path.join(d, e.name);
      if (e.isDirectory()) visit(p, r);
      else if (e.isFile()) { const st = fs.statSync(p); h.update(`${r}\0${st.size}\0${Math.floor(st.mtimeMs)}\0`); }
    }
  };
  visit(dir, '');
  return h.digest('hex').slice(0, 16);
}

/** Where a project's web side built for production is kept, by version. */
export const prebuildDir = (slug: string, version: string) => path.join(RUNTIME, 'projects', slug, 'prebuilt', version);

/**
 * A file of an app's website as the browser runs it: its API on the web's own address (an app generated before the base
 * project had this gets it here, and in the browser only).
 */
export function browserFile(rel: string, text: string): string {
  if (rel === 'next.config.ts') return proxiedConfig(text);
  if (rel === 'src/lib/services/api-client.ts') {
    return text.replace("constructor(baseUrl: string = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000') {",
      "constructor(baseUrl: string = process.env.NEXT_PUBLIC_API_URL === '' && typeof window !== 'undefined' ? window.location.origin : process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000') {");
  }
  if (/^src\/app\/api\/.*route\.ts$/.test(rel)) return text.replace('const API_URL = process.env.NEXT_PUBLIC_API_URL ??', 'const API_URL = process.env.APP_API_PROXY ||');
  return text;
}

/** The files of an app's website that `browserFile` may change. */
export const BROWSER_FILES = ['next.config.ts', 'src/lib/services/api-client.ts', 'src/app/api/files/[key]/route.ts', 'src/app/api/attachments/[id]/route.ts'];

/**
 * An app's compiled API as the browser runs it: there the app is in a frame of another site, where a `lax` session cookie
 * is never sent back.
 */
export const framedCookies = (js: string): string => js.replace(/sameSite:\s*['"]lax['"],\s*secure(?:\s*:\s*[\w.]+(?:\(\))?)?\s*,/g, "sameSite: 'none', secure: true, partitioned: true,");

/**
 * An app's next.config with its API proxied to on the web's own address (/apis → the API's port), so its session cookies and
 * calls work as in a deployment.
 */
export function proxiedConfig(text: string): string {
  const marker = 'const nextConfig: NextConfig = {';
  if (!text.includes(marker) || text.includes('APP_API_PROXY')) return text;
  return text.replace(marker, `${marker}\n  async rewrites() { return process.env.APP_API_PROXY ? [{ source: '/apis/:path*', destination: \`\${process.env.APP_API_PROXY}/apis/:path*\` }] : []; },`);
}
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
  /**
   * The project's web side built for production on this server (`next build`), for this version of its files: the page runs `next start` and compiles
   * nothing. False while it is being built (the page runs `next dev` meanwhile, as before), or when it couldn't be.
   */
  prebuilt: boolean;
  /** That production build under way now (the page waits for it a while rather than compile the site itself). */
  prebuilding: boolean;
}

@Injectable()
export class RuntimeService {
  private log = new Logger('Runtime');
  private building = new Map<string, Promise<void>>();
  /** Kits are built one at a time: each takes about 3 GB of memory (two at once would not fit a small server). */
  private queue: Promise<unknown> = Promise.resolve();
  private errors = new Map<string, string>();
  private dumping = new Map<string, Promise<string>>();
  /** Production builds under way (by project and version), one at a time, and why the last one of a project failed. */
  private prebuilding = new Map<string, Promise<void>>();
  private prebuildQueue: Promise<unknown> = Promise.resolve();
  private prebuildErrors = new Map<string, string>();

  /** Where a project's files are, and which package lists make its kit. */
  private layout(kind: RuntimeKind, slug: string) {
    if (kind === 'site') {
      const root = path.join(GEN_SITES, slug);
      return { root, pkgs: { site: path.join(root, 'package.json') } as Record<string, string>, omitDev: [] as string[] };
    }
    const root = path.join(GEN, slug);
    const own = { web: path.join(root, 'web', 'package.json'), api: path.join(root, 'api', 'package.json') };
    // the shared bundle once it is made; until then an app keeps the bundle of its own it may have
    const shared = sharedAppKit(own);
    const made = (p: Record<string, string>) => { try { return fs.existsSync(path.join(KITS, this.keyOf(p, ['api']), 'kit.json')); } catch { return false; } };
    const pkgs = shared && (made(shared) || !made(own)) ? shared : own;
    return { root, pkgs: pkgs as Record<string, string>, omitDev: ['api'] };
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
    return this.keyOf(pkgs, omitDev);
  }


  manifest(kind: RuntimeKind, slug: string): RuntimeManifest {
    const unsupported = this.unsupported(kind, slug);
    if (unsupported) return { kind, unsupported, kit: '', chunks: null, building: false, buildError: null, hasSave: false, prebuilt: false, prebuilding: false };
    const kit = this.kitKey(kind, slug);
    const file = path.join(KITS, kit, 'kit.json');
    const chunks = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as { dirs: RuntimeManifest['chunks'] }).dirs : null;
    return { kind, unsupported: null, kit, chunks, building: this.building.has(kit), buildError: this.errors.get(kit) ?? null, hasSave: !!this.latestSave(slug), prebuilt: this.prebuild(kind, slug), prebuilding: [...this.prebuilding.keys()].some((k) => k.startsWith(`${slug}:`)) };
  }

  /* ---------- the web side built for production, once per version: the browser runs it, compiling nothing ---------- */
  //
  // Measured 2026-12-04: a website's first page took ~14 s to compile in the tab (`next dev` with Next's WebAssembly compiler, in a WebContainer), and every other
  // page compiled again when it was first opened. Built here once (`next build --webpack`, ~20 s, ~10 MB without its cache), `next start` in the tab is
  // ready at once and every page is already rendered.

  /** The folder that is built: a website's own, an app's web. */
  private webDir(kind: RuntimeKind, slug: string): string {
    const { root } = this.layout(kind, slug);
    return kind === 'site' ? root : path.join(root, 'web');
  }

  /**
   * Whether this version of the project's web side is built for the browser. One that isn't is started building in the background (one build at a time on
   * this server), so the next visit has it; older versions are removed once a newer one is built. Never throws: a project that can't be built runs `next dev`.
   */
  prebuild(kind: RuntimeKind, slug: string): boolean {
    if (process.env.STUDIO_RUNTIME_PREBUILD === 'off') return false;
    let version: string, out: string;
    try {
      version = webVersion(this.webDir(kind, slug));
      out = prebuildDir(slug, version);
    } catch { return false; }
    if (fs.existsSync(path.join(out, 'web', '.next', 'BUILD_ID'))) return true;
    try { if (fs.existsSync(path.join(prebuildDir(slug, webVersion(this.webDir(kind, slug), true)), 'web', '.next', 'BUILD_ID'))) return true; } catch { /* none */ }
    // an app built in a sandbox has no packages here: it is built there (machines.service.ts prepareRuntime)
    if (kind === 'app' && runner() === 'e2b' && !fs.existsSync(path.join(this.webDir(kind, slug), 'node_modules'))) return false;
    const key = `${slug}:${version}`;
    if (this.prebuilding.has(key) || this.prebuildErrors.get(slug) === version) return false;
    const turn = this.prebuildQueue.then(() => this.buildWeb(kind, slug, version, out));
    this.prebuildQueue = turn.catch(() => undefined);
    const p = turn
      .then(() => { this.prebuildErrors.delete(slug); this.dropOlder(slug, version); })
      .catch((e: Error) => { this.prebuildErrors.set(slug, version); this.log.warn(`${slug}: not built for the browser (${e.message.split('\n').slice(-2).join(' ').slice(0, 300)}); it runs next dev there`); })
      .finally(() => this.prebuilding.delete(key));
    this.prebuilding.set(key, p);
    return false;
  }

  /** Copies the web side (its packages linked, not copied), as the tree would give it, and builds it for production. */
  private async buildWeb(kind: RuntimeKind, slug: string, version: string, out: string): Promise<void> {
    const src = this.webDir(kind, slug);
    // built aside and moved into place once whole: `next build` writes its BUILD_ID long before it has finished, and a page that took a half-built one
    // found no prerender manifest and showed nothing
    const aside = `${out}.building`;
    const dir = path.join(aside, 'web');
    const t0 = Date.now();
    fs.rmSync(aside, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    fs.cpSync(src, dir, { recursive: true, filter: (f) => { const n = path.basename(f); return f === src || !(SKIP.has(n) || n.startsWith('.env')); } });
    // (a website written in a sandbox came without its packages: they are the kit's, as the scaffold links them)
    const own = path.join(src, 'node_modules');
    fs.symlinkSync(kind === 'site' && !fs.existsSync(own) ? path.join(REPO, 'studio', 'sitekit', 'node_modules') : own, path.join(dir, 'node_modules'), 'dir');
    for (const rel of kind === 'app' ? BROWSER_FILES : []) {
      const file = path.join(dir, rel);
      if (fs.existsSync(file)) fs.writeFileSync(file, browserFile(rel, fs.readFileSync(file, 'utf8')));
    }
    // (an app's calls to its API go to the web's own address inside the container, proxied to the API: set when it is built, as `next build` keeps rewrites)
    const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1', ...studioOriginEnv(), ...(kind === 'app' ? { NEXT_PUBLIC_API_URL: '', APP_API_PROXY: `http://localhost:3001` } : {}) };
    this.log.log(`${slug}: building ${kind === 'site' ? 'the website' : 'the app'} for the browser (${version})`);
    await run(path.join(dir, 'node_modules', '.bin', 'next'), ['build', '--webpack'], { cwd: dir, env, maxBuffer: 64 * 1048576, timeout: 10 * 60_000 });
    fs.rmSync(path.join(dir, '.next', 'cache'), { recursive: true, force: true });
    fs.unlinkSync(path.join(dir, 'node_modules'));
    fs.rmSync(out, { recursive: true, force: true });
    fs.renameSync(aside, out);
    this.log.log(`${slug}: built for the browser in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }

  private dropOlder(slug: string, keep: string) {
    const dir = path.join(RUNTIME, 'projects', slug, 'prebuilt');
    for (const v of fs.existsSync(dir) ? fs.readdirSync(dir) : []) if (v !== keep && !v.endsWith('.building')) fs.rmSync(path.join(dir, v), { recursive: true, force: true });
  }

  /** The built web side for this version, as the page mounts it (its sources and `.next`, without what only a build reads), or null. */
  private prebuiltTree(kind: RuntimeKind, slug: string): FileTree | null {
    if (process.env.STUDIO_RUNTIME_PREBUILD === 'off') return null;
    let dir = path.join(prebuildDir(slug, webVersion(this.webDir(kind, slug))), 'web');
    if (!fs.existsSync(path.join(dir, '.next', 'BUILD_ID'))) dir = path.join(prebuildDir(slug, webVersion(this.webDir(kind, slug), true)), 'web');
    if (!fs.existsSync(path.join(dir, '.next', 'BUILD_ID'))) return null;
    const NOT = new Set(['cache', 'trace', 'types', 'diagnostics']);
    return this.walk(dir, (n, rel) => n === 'node_modules' || (rel.startsWith('.next/') && rel.split('/').length === 2 && NOT.has(n)) || n.endsWith('.map'));
  }

  /** The bundle a project runs on, known before the project is built (an app: the shared one), with its chunks when it is made. */
  kitOf(kind: RuntimeKind, slug: string): { kind: RuntimeKind; kit: string; chunks: RuntimeManifest['chunks'] } | null {
    try {
      const { root, pkgs, omitDev } = this.layout(kind, slug);
      const shared = kind === 'app' && !fs.existsSync(path.join(root, 'web', 'package.json')) ? sharedAppKit() : null;
      const lists = shared ?? pkgs;
      if (!Object.values(lists).every((f) => fs.existsSync(f))) return null;
      const kit = this.keyOf(lists as Record<string, string>, omitDev);
      const file = path.join(KITS, kit, 'kit.json');
      return { kind, kit, chunks: fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as { dirs: RuntimeManifest['chunks'] }).dirs : null };
    } catch {
      return null;
    }
  }

  /** Build the project's kit when it has none (one kit at a time, the others wait their turn; a few minutes, once). */
  buildKit(kind: RuntimeKind, slug: string): RuntimeManifest {
    const m = this.manifest(kind, slug);
    if (m.unsupported) throw new BadRequestException(m.unsupported);
    if (m.chunks || m.building) return m;
    const { pkgs, omitDev } = this.layout(kind, slug);
    this.startKit(m.kit, pkgs, omitDev, `${kind} ${slug}`);
    return { ...m, building: true };
  }

  /**
   * The bundle every app shares, made when Studio starts (builds in sandboxes only), so a new app never waits for one: a few minutes,
   * once per version of the base project's packages.
   */
  onApplicationBootstrap() {
    if (runner() !== 'e2b' || process.env.STUDIO_ROLE === 'web') return;
    setTimeout(() => {
      try {
        const pkgs = sharedAppKit();
        if (!pkgs) return;
        const key = this.keyOf(pkgs, ['api']);
        if (!fs.existsSync(path.join(KITS, key, 'kit.json')) && !this.building.has(key)) this.startKit(key, pkgs, ['api'], 'every app');
      } catch (e) {
        this.log.warn(`the shared app bundle: ${(e as Error).message}`);
      }
    }, 20_000).unref?.();
  }

  private keyOf(pkgs: Record<string, string>, omitDev: string[]): string {
    const h = createHash('sha256').update('kit-v1\0');
    for (const [name, file] of Object.entries(pkgs).sort()) {
      const pkg = JSON.parse(fs.readFileSync(file, 'utf8')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
      const deps = { ...pkg.dependencies, ...(omitDev.includes(name) ? {} : pkg.devDependencies) };
      h.update(name).update('\0').update(JSON.stringify(Object.entries(deps).sort())).update('\0');
    }
    return h.digest('hex').slice(0, 16);
  }

  private startKit(kit: string, pkgs: Record<string, string>, omitDev: string[], what: string) {
    const m = { kit };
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
    this.log.log(`kit ${m.kit}: building for ${what}`);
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
    if (kind === 'site') return this.prebuiltTree(kind, slug) ?? this.walk(root, (n) => SKIP.has(n) || n.startsWith('.env'));

    const api = path.join(root, 'api');
    const main = path.join(api, 'dist', 'main.js');
    if (runner() === 'e2b') {
      if (!fs.existsSync(main)) throw new BadRequestException('This app is still being prepared for the browser. Try again when its build has finished.');
    } else if (!fs.existsSync(main) || fs.statSync(main).mtimeMs < this.newest(path.join(api, 'src'))) {
      this.log.log(`${slug}: building the API for the browser runtime …`);
      await run('bun', ['run', 'build'], { cwd: api, maxBuffer: 32 * 1048576 });
    }
    const built = this.prebuiltTree(kind, slug);
    const web = built ?? this.walk(path.join(root, 'web'), (n) => SKIP.has(n) || n === '.env');
    // its API answers on the web's own address inside the container (/apis → the API's port): one origin, so its
    // session cookies and calls work as in a deployment (a prebuilt web has it already)
    for (const rel of built ? [] : BROWSER_FILES) {
      const parts = rel.split('/');
      let at: FileTree | undefined = web;
      for (const dir of parts.slice(0, -1)) { const n: FileTree[string] | undefined = at?.[dir]; at = n && 'directory' in n ? n.directory : undefined; }
      const n = at?.[parts.at(-1)!];
      if (n && 'file' in n && 'contents' in n.file) n.file.contents = browserFile(rel, n.file.contents);
    }
    const apiDist = this.walk(path.join(api, 'dist'), (n) => n.endsWith('.map') || n.endsWith('.d.ts') || n.endsWith('.tsbuildinfo'));
    const framed = (t: FileTree) => {
      for (const [name, n] of Object.entries(t)) {
        if ('directory' in n) framed(n.directory);
        else if (name.endsWith('.js') && 'contents' in n.file) n.file.contents = framedCookies(n.file.contents);
      }
    };
    framed(apiDist);
    const apiTree: FileTree = {
      'package.json': { file: { contents: fs.readFileSync(path.join(api, 'package.json'), 'utf8') } },
      '.env': { file: { contents: fs.readFileSync(path.join(api, '.env'), 'utf8') } },
      dist: { directory: apiDist },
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
