/** The app generator's commands, run by Studio itself (never by a model), with their whole output. */
import { spawn } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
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
 * Next's route types (`.next/types`, `.next/dev/types`, which the web tsconfig includes) are left out: they describe the
 * routes the last dev server saw, so after a rebuild with a new site map they name pages that are gone. The dev server
 * writes them again when it starts.
 */
export async function typeCheck(root: string, slug: string, timeoutMs = 240_000): Promise<{ errors: string[]; timedOut: string[] }> {
  const parts = await Promise.all(
    ['web', 'api'].map(
      (part) =>
        new Promise<{ part: string; errors: string[]; timedOut: boolean }>((resolve) => {
          const cwd = path.join(root, 'gen-projects', slug, part);
          const bin = path.join(cwd, 'node_modules', '.bin', 'tsc');
          if (!existsSync(bin)) return resolve({ part, errors: [], timedOut: false });
          if (part === 'web') for (const dir of [['.next', 'types'], ['.next', 'dev', 'types']]) rmSync(path.join(cwd, ...dir), { recursive: true, force: true });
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
