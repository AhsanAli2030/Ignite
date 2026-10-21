/**
 * Write-ahead ledger of everything the harness creates outside its own
 * `.out/`: temporary template-module files, generated projects, databases and
 * server process groups. `sweep()` undoes only ledger entries that ALSO pass a
 * shape guard, so a corrupted ledger can never point it at something real.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { GEN_PROJECTS, REPO, STATE, TEMPLATE_MODULES } from './env';
import { dropDb } from './mysql';
import { run } from './proc';

export type Entry =
  | { kind: 'template'; path: string; sha: string }
  | { kind: 'project'; path: string }
  | { kind: 'db'; name: string }
  | { kind: 'pgid'; pid: number; cmd: string };

const FILE = join(STATE, 'ledger.json');

function load(): Entry[] {
  return existsSync(FILE) ? (JSON.parse(readFileSync(FILE, 'utf8')) as Entry[]) : [];
}
function save(entries: Entry[]): void {
  writeFileSync(FILE, JSON.stringify(entries, null, 2));
}
const key = (e: Entry) => JSON.stringify(e.kind === 'template' ? { k: e.kind, p: e.path } : e);

export function record(entry: Entry): void {
  const entries = load().filter((e) => key(e) !== key(entry));
  entries.push(entry);
  save(entries);
}
export function forget(entry: Entry): void {
  save(load().filter((e) => key(e) !== key(entry)));
}

export function sha(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

async function isUntracked(path: string): Promise<boolean> {
  const r = await run(['git', 'ls-files', '--error-unmatch', relative(REPO, path)], { cwd: REPO, timeoutMs: 20_000 });
  return r.code !== 0;
}

/** Undo every ledgered item that passes its guard. Safe to call repeatedly. */
export async function sweep(kinds: Entry['kind'][] = ['pgid', 'template', 'project', 'db']): Promise<string[]> {
  const done: string[] = [];
  for (const kind of kinds) {
    for (const e of load().filter((x) => x.kind === kind)) {
      try {
        if (e.kind === 'pgid') {
          const ps = await run(['ps', '-o', 'command=', '-p', String(e.pid)], { timeoutMs: 10_000 });
          if (ps.out.includes('gen-projects/edge-')) {
            try { process.kill(-e.pid, 'SIGTERM'); } catch {}
            await Bun.sleep(2000);
            try { process.kill(-e.pid, 'SIGKILL'); } catch {}
            done.push(`killed pgid ${e.pid}`);
          }
        } else if (e.kind === 'template') {
          const inTemplate = e.path.startsWith(TEMPLATE_MODULES + '/') && /\/edge[a-z0-9]*\.(def\.ts|workflow\.json|defaults)/.test(e.path);
          if (inTemplate && existsSync(e.path) && (await isUntracked(e.path))) {
            rmSync(e.path, { recursive: true, force: true });
            done.push(`removed ${relative(REPO, e.path)}`);
          }
        } else if (e.kind === 'project') {
          if (e.path.startsWith(GEN_PROJECTS + '/edge-') && existsSync(e.path)) {
            rmSync(e.path, { recursive: true, force: true });
            done.push(`removed ${relative(REPO, e.path)}`);
          }
        } else if (e.kind === 'db') {
          await dropDb(e.name);
          done.push(`dropped ${e.name}`);
        }
        forget(e);
      } catch (err) {
        done.push(`! sweep ${e.kind} failed: ${(err as Error).message}`);
      }
    }
  }
  return done;
}
