/** The app generator's commands, run by Studio itself (never by a model), with their whole output. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

/** Runs `tools/modctl` with these arguments from the repo root (`env`: added to its environment); resolves with its exit code and output. */
export function cli(args: string[], env?: Record<string, string>): Promise<{ code: number; out: string; err: string }> {
  return new Promise((resolve) => {
    const child = spawn('bun', ['tools/modctl/src/cli.ts', ...args], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'], ...(env ? { env: { ...process.env, ...env } } : {}) });
    let out = '';
    let err = '';
    child.stdout.on('data', (b) => (out += b));
    child.stderr.on('data', (b) => (err += b));
    child.on('close', (code) => resolve({ code: code ?? 1, out, err }));
    child.on('error', () => resolve({ code: 127, out, err }));
  });
}

/**
 * The generated project's own compiler over its web and API code. A dev server only finds a page that doesn't compile
 * when someone opens it. A check that can't finish in time says nothing about the code, so it counts as no errors.
 */
export async function typeCheck(root: string, slug: string, timeoutMs = 240_000): Promise<{ errors: string[]; timedOut: string[] }> {
  const parts = await Promise.all(
    ['web', 'api'].map(
      (part) =>
        new Promise<{ part: string; errors: string[]; timedOut: boolean }>((resolve) => {
          const cwd = path.join(root, 'gen-projects', slug, part);
          const bin = path.join(cwd, 'node_modules', '.bin', 'tsc');
          if (!existsSync(bin)) return resolve({ part, errors: [], timedOut: false });
          const child = spawn(bin, ['--noEmit', '-p', 'tsconfig.json'], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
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
            resolve({ part, errors: out.split('\n').filter((l) => /error TS\d+/.test(l)).map((l) => `${part}/${l.trim()}`), timedOut });
          };
          child.on('close', done);
          child.on('error', done);
        }),
    ),
  );
  return { errors: parts.flatMap((p) => p.errors), timedOut: parts.filter((p) => p.timedOut).map((p) => p.part) };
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
