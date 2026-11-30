/**
 * Child processes for builds and previews. Each runs in its own process group (detached) so a
 * cancel or stop takes down everything it started (bun → next, nest, chrome …).
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import http from 'node:http';
import net from 'node:net';

export type Running = { child: ChildProcess; done: Promise<number> };

/**
 * What a child may inherit from this process: the shell basics, never Studio's own .env, and where the browser is (`STUDIO_CHROME`: the builder's
 * pictures and a website's page checks launch it, and its default is a macOS path, so on any other machine every child needs to be told),
 * and which model and effort each part of Studio runs on (`STUDIO_MODEL_*`, `STUDIO_EFFORT_*`: the builder reads them, and none is a secret).
 */
// STUDIO_VARIETY2, STUDIO_HISTORY_IGNORE and STUDIO_HISTORY_IGNORE_BEFORE: a measurement's before/after switches (studio/builder/src/site/page-variety.ts, site/common.ts)
// STUDIO_ASKS: `off` stops the website runners keeping and checking what the person asked for (studio/builder/src/site/asks.ts)
const INHERIT = ['PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'TMPDIR', 'TERM', 'STUDIO_CHROME', 'STUDIO_VARIETY2', 'STUDIO_HISTORY_IGNORE', 'STUDIO_HISTORY_IGNORE_BEFORE', 'STUDIO_ASKS'];

/**
 * The environment for a child process. This API runs with studio/api/.env loaded (DATABASE_URL =
 * studio_db, PORT = 3201, JWT secrets …); a generated app reads DATABASE_URL and PORT from its
 * environment first, so inheriting them made app:create push its schema at studio_db and a preview
 * listen on Studio's port. Children get the shell basics plus exactly what the caller passes.
 */
export function childEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined && (INHERIT.includes(k) || k.startsWith('LC_') || k.startsWith('STUDIO_MODEL_') || k.startsWith('STUDIO_EFFORT_'))) env[k] = v;
  }
  return { ...env, ...extra };
}

export function spawnGroup(
  cmd: string,
  args: string[],
  opts: { cwd: string; env?: NodeJS.ProcessEnv; log?: string; onLine?: (line: string) => void; onErrLine?: (line: string) => void },
): Running {
  const child = spawn(cmd, args, { cwd: opts.cwd, env: childEnv(opts.env), detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const log = opts.log ? createWriteStream(opts.log, { flags: 'a' }) : null;
  const lines = (fn?: (l: string) => void) => {
    let buf = '';
    return (chunk: Buffer) => {
      log?.write(chunk);
      if (!fn) return;
      buf += chunk.toString('utf8');
      let i: number;
      while ((i = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, i).replace(/\r$/, '');
        buf = buf.slice(i + 1);
        if (line) fn(line);
      }
    };
  };
  child.stdout?.on('data', lines(opts.onLine));
  child.stderr?.on('data', lines(opts.onErrLine));
  const done = new Promise<number>((resolve) => {
    child.on('error', () => resolve(127));
    child.on('close', (code, signal) => {
      log?.end();
      resolve(code ?? (signal ? 143 : 1));
    });
  });
  return { child, done };
}

export function alive(pid: number | null | undefined): boolean {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** SIGTERM the whole group, then SIGKILL whatever is left after a grace period. */
export async function killGroup(pid: number | null | undefined, graceMs = 5000) {
  if (!pid) return;
  const sig = (s: NodeJS.Signals) => {
    try { process.kill(-pid, s); } catch { try { process.kill(pid, s); } catch { /* gone */ } }
  };
  sig('SIGTERM');
  const until = Date.now() + graceMs;
  while (Date.now() < until && alive(pid)) await sleep(200);
  if (alive(pid)) sig('SIGKILL');
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** True when something accepts connections on the port. */
export function listening(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const s = net.connect({ port, host: '127.0.0.1' });
    const done = (v: boolean) => { s.destroy(); resolve(v); };
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
    s.setTimeout(800, () => done(false));
  });
}

/**
 * The status a URL answers with. Not `fetch`: on Node 24 its socket setup can throw `setTypeOfService EINVAL` from a
 * callback no caller can catch, when a server goes away at the wrong moment, and that takes down the API and every build.
 */
function statusOf(url: string, timeoutMs: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error('timed out')));
    req.on('error', reject);
  });
}

/** Polls a URL until it answers below 500, or the time runs out. */
export async function waitHttp(url: string, timeoutMs: number, stop?: () => boolean): Promise<boolean> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (stop?.()) return false;
    try {
      if ((await statusOf(url, 5000)) < 500) return true;
    } catch {
      /* not up yet */
    }
    await sleep(1500);
  }
  return false;
}
