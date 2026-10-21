/** Child-process helpers: captured runs with a timeout, and detached
 *  long-running servers stopped by process group. All output is masked. */
import { childEnv, mask } from './env';

export interface RunResult {
  code: number;
  out: string;
  ms: number;
  timedOut: boolean;
}

export async function run(
  cmd: string[],
  opts: { cwd?: string; env?: Record<string, string>; timeoutMs?: number; input?: string } = {},
): Promise<RunResult> {
  const started = Date.now();
  const proc = Bun.spawn(cmd, {
    cwd: opts.cwd,
    env: childEnv(opts.env),
    stdin: opts.input !== undefined ? new Blob([opts.input]) : 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    proc.kill('SIGKILL');
  }, opts.timeoutMs ?? 300_000);
  const [stdout, stderr] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  const code = await proc.exited;
  clearTimeout(timer);
  const out = mask(`${stdout}${stderr ? `\n${stderr}` : ''}`).replace(/\x1b\[[0-9;]*m/g, '');
  return { code: timedOut ? 124 : code, out, ms: Date.now() - started, timedOut };
}

export interface Server {
  pid: number;
  logPath: string;
  stop(): Promise<void>;
}

/** Start a long-running command in its own process group, logging to a file. */
export function startServer(cmd: string[], opts: { cwd: string; env?: Record<string, string>; logPath: string }): Server {
  const { openSync } = require('node:fs') as typeof import('node:fs');
  const fd = openSync(opts.logPath, 'a');
  const { spawn } = require('node:child_process') as typeof import('node:child_process');
  const child = spawn(cmd[0], cmd.slice(1), {
    cwd: opts.cwd,
    env: childEnv(opts.env),
    detached: true,
    stdio: ['ignore', fd, fd],
  });
  child.unref();
  const pid = child.pid!;
  return {
    pid,
    logPath: opts.logPath,
    async stop() {
      try {
        process.kill(-pid, 'SIGTERM');
      } catch {
        return;
      }
      for (let i = 0; i < 30; i++) {
        await Bun.sleep(500);
        try {
          process.kill(-pid, 0);
        } catch {
          return;
        }
      }
      try {
        process.kill(-pid, 'SIGKILL');
      } catch {}
    },
  };
}

export async function waitForHttp(url: string, timeoutMs = 180_000, ok = (s: number) => s < 500): Promise<boolean> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(60_000) });
      if (ok(res.status)) return true;
    } catch {}
    await Bun.sleep(1000);
  }
  return false;
}

export async function portFree(port: number): Promise<boolean> {
  const r = await run(['lsof', '-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { timeoutMs: 10_000 });
  return r.out.trim() === '';
}
