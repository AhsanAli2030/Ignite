/**
 * A generated app's API as a preview runs it (preview.service.ts): `bun <this>` in gen-projects/<slug>/api. It runs the API under Bun with the
 * preload that makes its `AuthUser` import type-only (preview-preload.ts), which boots in 1–7 s where `nest start --watch` type-checks for 20–89 s
 * first, and starts it again when its source changes, as `--watch` would (Bun's own watcher doesn't see files a preload plugin loads).
 *
 *   - Started again only when a file's contents really changed (a build's app:gen writes every file again, most of them the same), and only once
 *     the writing has stopped for a moment (`prisma generate` writes ~30 files): never a storm of restarts.
 *   - Its Prisma client generated first when it isn't there (as the app's own `dev` script does).
 *   - An API that stops before it ever answered: this exits with FAILED, and the preview starts it the old way (`nest start --watch`). One that
 *     answered once and stops after a change (a file half written) waits for the next change, as `--watch` does.
 *
 * Node APIs only (Bun runs it; Studio's API compiles it with the rest and never imports it).
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, watch } from 'node:fs';
import http from 'node:http';
import path from 'node:path';

/** What the preview reads as "start it the old way". */
export const FAILED = 3;
/** The writing has stopped this long: the API is started again (ms). */
const SETTLE_MS = 700;
/**
 * After its Prisma client changed, this long (ms): the generator makes the client first and writes the API's sources after it (app:gen's
 * clientFirst), so the two are one start, not a start on the old sources and another as they land.
 */
const SETTLE_CLIENT_MS = 2500;

/** The API's own source files and a fingerprint of each (what a change is measured against). */
function sources(dir: string, into = new Map<string, string>()): Map<string, string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) sources(p, into);
    else if (e.name.endsWith('.ts')) into.set(p, hashOf(p));
  }
  return into;
}
function hashOf(file: string): string {
  try {
    return createHash('sha1').update(readFileSync(file)).digest('hex');
  } catch {
    return '';   // gone (a file removed is a change too)
  }
}

function main() {
  const root = process.cwd();
  const src = path.join(root, 'src');
  const preload = path.join(__dirname, 'preview-preload.ts');
  const port = Number(process.env.PORT) || 3001;
  const say = (s: string) => process.stdout.write(`[studio api] ${s}\n`);

  if (!existsSync(path.join(src, 'generated', 'prisma', 'client.ts'))) {
    say('its Prisma client first');
    spawnSync('bun', ['run', 'prisma:generate'], { cwd: root, stdio: 'inherit' });
  }

  let seen = sources(src);
  let child: ChildProcess | null = null;
  let answered = false;
  let stopping = false;

  const start = () => {
    const t0 = Date.now();
    const c = spawn('bun', ['--preload', preload, 'src/main.ts'], { cwd: root, stdio: 'inherit', env: process.env });
    child = c;
    c.on('exit', (code, signal) => {
      if (child === c) child = null;
      if (stopping || signal) return;
      if (!answered) {
        say(`stopped (${code}) before it answered: the preview starts it with nest instead`);
        process.exit(FAILED);
      }
      say(`stopped (${code}); it starts again at the next change`);
    });
    // its first answer after each start, said with how long it took (and from then on a stop waits for the next change)
    const probe = () => {
      if (child !== c) return;
      http.get(`http://127.0.0.1:${port}/apis/v1/health`, (r) => {
        r.resume();
        if (r.statusCode && r.statusCode < 500) { answered = true; say(`answering in ${((Date.now() - t0) / 1000).toFixed(1)} s`); } else setTimeout(probe, 300);
      }).on('error', () => setTimeout(probe, 300)).setTimeout(2000, function () { this.destroy(); });
    };
    setTimeout(probe, 300);
  };

  const stop = (c: ChildProcess) => new Promise<void>((resolve) => {
    if (c.exitCode !== null || c.signalCode !== null) return resolve();
    const t = setTimeout(() => c.kill('SIGKILL'), 3000);
    c.once('exit', () => { clearTimeout(t); resolve(); });
    c.kill('SIGTERM');
  });

  let timer: ReturnType<typeof setTimeout> | null = null;
  /** When the writing will have stopped long enough (ms): SETTLE_MS after the last change, SETTLE_CLIENT_MS after the client's last. */
  let due = 0;
  let restarting = false;
  const restart = async () => {
    timer = null;
    due = 0;
    if (restarting) { timer = setTimeout(() => void restart(), SETTLE_MS); return; }
    const now = sources(src);
    const changed = [...now].filter(([f, h]) => seen.get(f) !== h).length + [...seen.keys()].filter((f) => !now.has(f)).length;
    seen = now;
    if (!changed) return;
    restarting = true;
    say(`${changed} file${changed === 1 ? '' : 's'} changed: starting again`);
    if (child) await stop(child);
    restarting = false;
    start();
  };
  watch(src, { recursive: true }, (_e, name) => {
    if (!name || !String(name).endsWith('.ts')) return;
    const now = Date.now();
    due = Math.max(due, now + (/(^|[\\/])generated[\\/]/.test(String(name)) ? SETTLE_CLIENT_MS : SETTLE_MS));
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void restart(), due - now);
  });

  const quit = () => {
    stopping = true;
    const c = child;
    void (c ? stop(c) : Promise.resolve()).then(() => process.exit(0));
  };
  process.on('SIGTERM', quit);
  process.on('SIGINT', quit);
  start();
}

// (run as a script only: compiled with Studio's API, it is never imported)
if (/preview-api\.ts$/.test(process.argv[1] ?? '')) main();
