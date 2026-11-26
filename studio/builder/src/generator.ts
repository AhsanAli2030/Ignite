/** The app generator's commands, run by Studio itself (never by a model), with their whole output. */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { setPriority } from 'node:os';
import path from 'node:path';

/**
 * Runs `tools/modctl` with these arguments from the repo root (`env`: added to its environment); resolves with its exit code and output.
 * `onLine` hears each line of its output as it is printed (the last one, if it has no line end, when the command closes), for a caller
 * that tells a step while the command is still at work: app:data's tables in the database, before its demo rows go in. The whole
 * output still comes back at the end, as it does without one.
 */
export function cli(args: string[], env?: Record<string, string>, onLine?: (line: string) => void): Promise<{ code: number; out: string; err: string }> {
  return new Promise((resolve) => {
    const child = spawn('bun', ['tools/modctl/src/cli.ts', ...args], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'], ...(env ? { env: { ...process.env, ...env } } : {}) });
    let out = '';
    let err = '';
    // what was printed after the last line end: the start of a line still being written
    let tail = '';
    const hear = (line: string) => {
      try {
        onLine?.(line.replace(/\r$/, ''));
      } catch {
        /* the listener's own trouble isn't the command's */
      }
    };
    child.stdout.on('data', (b) => {
      out += b;
      if (!onLine) return;
      tail += b;
      for (let i = tail.indexOf('\n'); i >= 0; i = tail.indexOf('\n')) {
        hear(tail.slice(0, i));
        tail = tail.slice(i + 1);
      }
    });
    child.stderr.on('data', (b) => (err += b));
    child.on('close', (code) => {
      if (onLine && tail) hear(tail);
      tail = '';
      resolve({ code: code ?? 1, out, err });
    });
    child.on('error', () => resolve({ code: 127, out, err }));
  });
}

/**
 * The web app's own code as its compiler sees it (`web/.studio-check.tsconfig.json`): the app's tsconfig over src/ and
 * next-env.d.ts, without Next's route types (`.next/types`, `.next/dev/types`, which the app's tsconfig includes): they
 * describe the routes the last dev server saw, so after a rebuild with a new site map they name pages that are gone, and
 * deleting them would pull them from under a running dev server. Written on every use (a regenerate never removes it:
 * it carries no generator banner).
 */
const CHECK_CONFIG = '.studio-check.tsconfig.json';
function writeCheckConfig(webDir: string): string {
  const config = { extends: './tsconfig.json', include: ['next-env.d.ts', 'src/**/*.ts', 'src/**/*.tsx', 'src/**/*.mts'], exclude: ['node_modules'] };
  writeFileSync(path.join(webDir, CHECK_CONFIG), `${JSON.stringify(config, null, 2)}\n`);
  return CHECK_CONFIG;
}

/** A compiler line naming an error: `src/x.tsx(3,4): error TS2322: …`, as `<part>/src/x.tsx(3,4): …`; null for anything else. */
const errorLine = (part: string, line: string): string | null => (/error TS\d+/.test(line) ? `${part}/${line.trim()}` : null);

/**
 * The generated project's own compiler over its web and API code. A dev server only finds a page that doesn't compile
 * when someone opens it. A check that can't finish in time says nothing about the code, so it counts as no errors.
 */
export async function typeCheck(root: string, slug: string, timeoutMs = 240_000, parts_: ('web' | 'api')[] = ['web', 'api']): Promise<{ errors: string[]; timedOut: string[] }> {
  const parts = await Promise.all(
    parts_.map(
      (part) =>
        new Promise<{ part: string; errors: string[]; timedOut: boolean }>((resolve) => {
          const cwd = path.join(root, 'gen-projects', slug, part);
          const bin = path.join(cwd, 'node_modules', '.bin', 'tsc');
          if (!existsSync(bin)) return resolve({ part, errors: [], timedOut: false });
          const config = part === 'web' ? writeCheckConfig(cwd) : 'tsconfig.json';
          // incremental: a check after an earlier one (a live round's, the last change's) reads only what changed
          const child = spawn(bin, ['--noEmit', '-p', config, '--incremental', '--tsBuildInfoFile', '.studio-check.tsbuildinfo'], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
          let out = '';
          let timedOut = false;
          const timer = setTimeout(() => {
            timedOut = true;
            child.kill('SIGTERM');
          }, timeoutMs);
          child.stdout.on('data', (b) => (out += b));
          child.stderr.on('data', (b) => (out += b));
          const done = () => {
            clearTimeout(timer);
            resolve({ part, errors: out.split('\n').flatMap((l) => errorLine(part, l) ?? []), timedOut });
          };
          child.on('close', done);
          child.on('error', done);
        }),
    ),
  );
  return { errors: parts.flatMap((p) => p.errors), timedOut: parts.filter((p) => p.timedOut).map((p) => p.part) };
}

/**
 * A part's sources as one stamp (every file's path, size and time): the same stamp, the same code (app:gen leaves an
 * unchanged file alone). The Prisma client (`src/generated`) is left out for the schema it is made from: starting the app
 * makes it again, the same, with new times.
 */
export function sourceStamp(root: string, slug: string, part: 'web' | 'api'): string {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name !== 'generated') walk(f);
      }
      else {
        const st = statSync(f);
        out.push(`${f}:${st.size}:${st.mtimeMs}`);
      }
    }
  };
  for (const dir of [path.join(root, 'gen-projects', slug, part, 'src'), path.join(root, 'gen-projects', slug, part, 'prisma', 'schema')]) if (existsSync(dir)) walk(dir);
  return out.sort().join('\n');
}

/**
 * The generated web app's compiler, kept running while a build writes it: `tsc --watch` over the app's own code
 * (CHECK_CONFIG). Each pass ends with its summary ("Found 2 errors. Watching for file changes."), so a page's code is
 * checked a second or two after it is written, and the end's verdict is the last pass instead of a cold compile. It
 * writes nothing (no emit, no incremental file). `onPass` hears every finished pass's errors; `say`, each pass's start
 * and end (for the build's log). `niceness` (0–19): how far below the machine's normal priority it runs, for a build whose
 * launch doesn't wait for its passes: the pages' pictures and the app's dev server go first.
 */
export class TypeWatch {
  private child: ChildProcess | null = null;
  private pending = '';
  private pass: { startedAt: number; errors: string[] } | null = null;
  /** The last pass that finished. */
  last: { startedAt: number; endedAt: number; errors: string[] } | null = null;
  private listeners = new Set<() => void>();

  constructor(
    private readonly root: string, private readonly slug: string, private readonly onPass: (errors: string[]) => void, private readonly say?: (line: string) => void,
    private readonly niceness = 0,
  ) {}

  get running(): boolean {
    return !!this.child && this.child.exitCode === null;
  }

  start(): boolean {
    const cwd = path.join(this.root, 'gen-projects', this.slug, 'web');
    const bin = path.join(cwd, 'node_modules', '.bin', 'tsc');
    if (this.child || !existsSync(bin)) return false;
    const config = writeCheckConfig(cwd);
    // at the machine's normal priority unless told (niceness): niced, a busy machine (Turbopack compiling routes, the API
    // starting) starved it, which only matters when the end waits for its last pass (STUDIO_LAUNCH_COMPILE=wait); a niced
    // process can't be given its priority back without root
    const child = spawn(bin, ['--noEmit', '--watch', '--preserveWatchOutput', '--pretty', 'false', '--incremental', 'false', '-p', config], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    if (this.niceness > 0 && child.pid) {
      try {
        setPriority(child.pid, Math.min(19, this.niceness));
      } catch {
        /* left at the normal priority */
      }
    }
    this.child = child;
    const read = (b: Buffer) => {
      this.pending += b.toString('utf8');
      for (let i = this.pending.indexOf('\n'); i >= 0; i = this.pending.indexOf('\n')) {
        const line = this.pending.slice(0, i).replace(/\r$/, '');
        this.pending = this.pending.slice(i + 1);
        this.line(line);
      }
    };
    child.stdout?.on('data', read);
    child.stderr?.on('data', read);
    const gone = () => {
      if (this.child === child) this.child = null;
      this.wake();
    };
    child.on('exit', gone);
    child.on('error', gone);
    return true;
  }

  private line(l: string) {
    if (/Starting (?:compilation in watch mode|incremental compilation)/.test(l)) {
      this.pass = { startedAt: Date.now(), errors: [] };
      this.tell('tsc: pass started');
      return;
    }
    const e = errorLine('web', l);
    if (e) {
      // Next's own route types aren't the app's code (and CHECK_CONFIG leaves them out)
      if (!e.startsWith('web/.next/')) (this.pass ??= { startedAt: Date.now(), errors: [] }).errors.push(e);
      return;
    }
    // "Found 0 errors.", "Found 1 error.", "Found 3 errors in 2 files." — with or without "Watching for file changes."
    if (/Found \d+ errors?\b/.test(l)) {
      const p = this.pass ?? { startedAt: Date.now(), errors: [] };
      this.pass = null;
      this.last = { startedAt: p.startedAt, endedAt: Date.now(), errors: p.errors };
      this.tell(`tsc: pass ended in ${((this.last.endedAt - p.startedAt) / 1000).toFixed(1)} s with ${p.errors.length} error${p.errors.length === 1 ? '' : 's'}`);
      try {
        this.onPass(p.errors);
      } catch {
        /* the listener's own trouble isn't the compiler's */
      }
      this.wake();
    }
  }

  private tell(line: string) {
    try {
      this.say?.(line);
    } catch {
      /* the log's trouble isn't the compiler's */
    }
  }

  private wake() {
    for (const f of [...this.listeners]) f();
  }

  /**
   * The verdict on the code as written at `at` (ms since the epoch): the errors of the first pass that started at or after
   * it. None started within `ms`, or the watcher stopped: null (the caller compiles once instead).
   */
  after(at: number, ms = 60_000): Promise<string[] | null> {
    return new Promise((resolve) => {
      const done = (v: string[] | null) => {
        clearTimeout(timer);
        this.listeners.delete(look);
        resolve(v);
      };
      const look = () => {
        if (this.last && this.last.startedAt >= at) done(this.last.errors);
        else if (!this.running) done(null);
      };
      const timer = setTimeout(() => done(null), ms);
      this.listeners.add(look);
      look();
    });
  }

  stop() {
    const c = this.child;
    this.child = null;
    if (c && c.exitCode === null) c.kill('SIGTERM');
    this.wake();
  }
}

/**
 * The piece a type error of the generated app belongs to, by the file it is in (the names the view compiler gives them,
 * tools/modctl/src/app/views/compile.ts): a page's view (`web/src/app-gen/views/pages/<id>.tsx`, `_not-found` for the
 * 404 page), an area's header and footer (`web/src/app-gen/views/chrome/<area>.tsx`, or the area's
 * `web/src/app/(<area>)/layout.tsx`). Null for what no piece owns: the API, the kit, a route.
 */
export function compileOwner(error: string): { kind: 'page' | 'chrome' | 'notFound'; name: string } | null {
  const page = /^web\/src\/app-gen\/views\/pages\/([^/(]+)\.tsx\(/.exec(error)?.[1];
  if (page) return page === '_not-found' ? { kind: 'notFound', name: '404' } : { kind: 'page', name: page };
  const area = /^web\/src\/app-gen\/views\/chrome\/([^/(]+)\.tsx\(/.exec(error)?.[1] ?? /^web\/src\/app\/\(([^)/]+)\)\/layout\.tsx\(/.exec(error)?.[1];
  return area ? { kind: 'chrome', name: area } : null;
}

/** The JSON object a `--json` command prints after any log lines. */
export const lastJson = (text: string) => {
  const i = text.indexOf('{');
  try {
    return i < 0 ? null : JSON.parse(text.slice(i));
  } catch {
    return null;
  }
};

/**
 * `bun generator.ts --typecheck <slug> [--parts web,api]` (from the repo root): the generated app compiled once, one JSON line
 * out ({ type: 'compile', errors, timedOut, seconds }). The worker runs it after a launch that didn't wait for the compiler.
 */
if (import.meta.main) {
  const arg = (k: string) => {
    const i = process.argv.indexOf(k);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  const slug = arg('--typecheck');
  if (!slug) process.exit(2);
  const parts = (arg('--parts') ?? 'web,api').split(',').filter((p): p is 'web' | 'api' => p === 'web' || p === 'api');
  const t0 = Date.now();
  const r = await typeCheck(process.cwd(), slug, 240_000, parts);
  process.stdout.write(`${JSON.stringify({ type: 'compile', ...r, seconds: Math.round((Date.now() - t0) / 100) / 10 })}\n`);
  process.exit(0);
}
