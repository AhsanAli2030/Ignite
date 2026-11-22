/** Studio's own runs of a site's compiler and production build (agents never run commands). */
import { spawn } from 'node:child_process';
import path from 'node:path';

export type TscError = { file: string; line: number; message: string };

type Run = { code: number; out: string; signal: string | null; timedOut: boolean };

/**
 * A command with a hard limit. It resolves when the process exits, even if something keeps its output open, so a
 * check can never hang a build.
 */
function exec(cmd: string, args: string[], cwd: string, ms: number, env: Record<string, string> = {}): Promise<Run> {
  return new Promise((resolve) => {
    const base: Record<string, string> = {};
    for (const k of ['PATH', 'HOME', 'USER', 'LANG', 'TMPDIR']) if (process.env[k]) base[k] = process.env[k]!;
    const child = spawn(cmd, args, { cwd, env: { ...base, NEXT_TELEMETRY_DISABLED: '1', ...env } });
    let out = '';
    let finished = false;
    let timedOut = false;
    const finish = (code: number | null, signal: string | null) => {
      if (finished) return;
      finished = true;
      clearTimeout(limit);
      resolve({ code: code ?? 1, out, signal, timedOut });
    };
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    const limit = setTimeout(() => { timedOut = true; out += `\nTimed out after ${Math.round(ms / 1000)} s`; child.kill('SIGKILL'); finish(null, 'SIGKILL'); }, ms);
    child.on('close', (code, signal) => finish(code, signal));
    child.on('exit', (code, signal) => { setTimeout(() => finish(code, signal), 1500); });
    child.on('error', (e) => { out += e.message; finish(1, null); });
  });
}

/** Seconds on a quiet machine, minutes beside other builds: running out of time says nothing about the code. */
const TSC_LIMITS = { first: 120_000, again: 300_000 };

/**
 * The whole site through the compiler. A failure that says nothing, or a run that ran out of time, is run once more
 * before it counts. `timedOut`: it never finished, so there is no verdict on the code; `errors` is empty.
 */
export async function tsc(dir: string, limits = TSC_LIMITS): Promise<{ ok: boolean; errors: TscError[]; raw: string; timedOut: boolean }> {
  const once = (ms: number) => exec(path.join(dir, 'node_modules', '.bin', 'tsc'), ['--noEmit', '-p', '.', '--pretty', 'false', '--incremental', 'false'], dir, ms);
  let r = await once(limits.first);
  if (r.timedOut || (r.code !== 0 && !r.out.trim())) r = await once(limits.again);
  const errors: TscError[] = [];
  for (const m of r.out.matchAll(/^(.+?)\((\d+),\d+\): error (TS\d+): (.*(?:\n {2,}.*)*)$/gm)) errors.push({ file: m[1], line: Number(m[2]), message: `${m[3]}: ${m[4].replace(/\s*\n\s*/g, ' ')}`.slice(0, 500) });
  return { ok: r.code === 0, errors, raw: r.out.trim() || `The compiler stopped without saying why (exit ${r.code}${r.signal ? `, ${r.signal}` : ''})`, timedOut: r.timedOut };
}

export async function nextBuild(dir: string): Promise<{ ok: boolean; out: string }> {
  const r = await exec(path.join(dir, 'node_modules', '.bin', 'next'), ['build'], dir, 480_000, { STUDIO_PREVIEW: '1' });
  return { ok: r.code === 0, out: r.out };
}

/** What a failed production build said, cut to what helps. */
export function buildTail(out: string, lines = 40) {
  const clean = out.replace(/\u001b\[[0-9;]*m/g, '').split('\n').filter((l) => l.trim());
  const at = clean.findIndex((l) => /error|failed/i.test(l));
  return clean.slice(at === -1 ? -lines : Math.max(0, at - 2)).slice(0, lines).join('\n');
}
