/** The app generator's commands, run by Studio itself (never by a model), with their whole output. */
import { spawn } from 'node:child_process';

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

/** The JSON object a `--json` command prints after any log lines. */
export const lastJson = (text: string) => {
  const i = text.indexOf('{');
  try {
    return i < 0 ? null : JSON.parse(text.slice(i));
  } catch {
    return null;
  }
};
