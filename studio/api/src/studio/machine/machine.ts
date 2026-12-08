/**
 * Where a job's processes run (docs/studio-e2b-guide.md). On a laptop, this computer (nothing here is used). With
 * STUDIO_RUNNER=e2b, a project's E2B sandbox: the worker runs each job inside `machineScope.run(machine, …)`, and
 * everything the job starts through proc.ts (`spawnGroup`, `killGroup`, `alive`, `waitHttp`) goes to that sandbox
 * instead of this computer, so the builders, the generator and the app's dev servers need no change.
 *
 * A process in a sandbox gets a stand-in pid from a range no operating system uses, so the code that keeps pids
 * (the worker's runs, previews' pid files) works unchanged, and killGroup / alive know to ask the machine.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';

export interface RemoteProc {
  pid: number;
  done: Promise<number>;
  running(): boolean;
  kill(): Promise<void>;
}

export interface Machine {
  readonly kind: 'e2b';
  /** The project it belongs to. */
  readonly slug: string;
  /** Start a process (cwd and paths are this computer's: the machine maps them). */
  /** (Its stand-in pid is given by standIn.) */
  exec(cmd: string, args: string[], opts: { cwd: string; env: NodeJS.ProcessEnv; log?: string; onLine?: (l: string) => void; onErrLine?: (l: string) => void }): Omit<RemoteProc, 'pid'>;
  /** How this computer reaches a port of the machine (and how a browser does). */
  url(port: number): string;
  /** Files this computer changed, sent to the machine (before each process starts). */
  push(): Promise<void>;
  /** Files the machine changed, brought to this computer. */
  pull(): Promise<void>;
}

/**
 * Where builds run, read when asked (not when this file is loaded: studio/api/.env is loaded after the imports, so a
 * value read at load time was always "local" on the server, 2026-12-01).
 */
export const runner = (): 'e2b' | 'local' => (process.env.STUDIO_RUNNER === 'e2b' ? 'e2b' : 'local');

/** The machine of the job running in this async context, if any. */
export const machineScope = new AsyncLocalStorage<Machine>();
export const currentMachine = (): Machine | undefined => machineScope.getStore();

/** Stand-in pids: far above any real pid (Linux allows up to 4 194 304, macOS 99 999). */
const BASE = 1_500_000_000;
let next = BASE;
const remote = new Map<number, RemoteProc>();

export const isRemotePid = (pid: number | null | undefined): boolean => !!pid && pid >= BASE;
export const remoteProc = (pid: number | null | undefined): RemoteProc | undefined => (pid ? remote.get(pid) : undefined);

/**
 * A ChildProcess-shaped stand-in for a process on a machine: a pid, `exit` when it ends, no local pipes. What
 * spawnGroup's callers read of a child (its pid, `once('exit')`, `stdout`) is all there.
 */
export function standIn(proc: Omit<RemoteProc, 'pid'>): { child: ChildProcess; pid: number } {
  const pid = ++next;
  const rp: RemoteProc = { ...proc, pid };
  remote.set(pid, rp);
  const child = Object.assign(new EventEmitter(), { pid, stdout: null, stderr: null, kill: () => { void rp.kill(); return true; } }) as unknown as ChildProcess;
  void proc.done.then((code) => {
    (child as unknown as EventEmitter).emit('exit', code, null);
    (child as unknown as EventEmitter).emit('close', code, null);
    // kept a while after it ends: `alive` and `killGroup` may still ask
    setTimeout(() => remote.delete(pid), 10 * 60_000).unref?.();
  });
  return { child, pid };
}
